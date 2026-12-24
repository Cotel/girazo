import * as FileSystem from "node:fs";

import { afterEach, assert, beforeEach, describe, it } from "@effect/vitest";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Effect, Option, Schema } from "effect";
import { vi } from "vitest";

import * as ActionButton from "../src/screen/action-button.ts";
import * as Keyboard from "../src/screen/keyboard.ts";
import * as Session from "../src/session.ts";
import * as View from "../src/view.ts";

const { cases } = Move.MoveSchema;

const intents = View.IntentSchema.cases;

/** Only what a button needs: these tests run without a browser. */
class FakeElement extends EventTarget {
  readonly attributes = new Map<string, string>();

  append() {
    return this;
  }

  replaceChildren() {
    return this;
  }

  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
}

/** Round 3 passed with 29 points to spare: enough to renew twice. */
const openShop = Effect.gen(function* openShop() {
  const save = yield* Schema.decodeEffect(
    Schema.fromJsonString(Session.SaveSchema)
  )(
    FileSystem.readFileSync(
      new URL("fixtures/shop-game.json", import.meta.url),
      "utf-8"
    )
  );

  return yield* Session.resume(Option.some(save));
});

const renewal = (price: number): Option.Option<ActionButton.Action> =>
  Option.some({
    cost: price,
    intent: intents.RenewsOffer.make({ price }),
    isReady: true,
    text: "Three new cards",
  });

const renewAll = (session: Session.Session, asked: readonly View.Intent[]) =>
  Array.reduce(
    Array.filter(asked, View.IntentSchema.guards.RenewsOffer),
    session,
    (current, { price }) =>
      Option.match(Session.renewOffer(current, price), {
        onNone: () => current,
        onSome: (played) => played.session,
      })
  );

const boughtIn = (before: Session.Session, after: Session.Session) =>
  after.game.moves.length - before.game.moves.length;

const makeButton = () => {
  const asked: View.Intent[] = [];

  const button = ActionButton.make("plain", (intent) => {
    asked.push(intent);
  });

  return { asked, button };
};

const looksOff = ({ node }: ActionButton.ActionButton) =>
  node.getAttribute("aria-disabled") === "true";

describe("pressing twice in a row", () => {
  let now = 0;

  /** The page may hear of a press long after it was made. */
  const press = (node: HTMLElement, pressedAt: number, heardAt = pressedAt) => {
    now = heardAt;
    node.dispatchEvent(
      Object.defineProperty(new Event("click"), "timeStamp", {
        value: pressedAt,
      })
    );
  };

  beforeEach(() => {
    now = 1000;
    vi.stubGlobal("document", { createElement: () => new FakeElement() });
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.effect("buys once when the button has not changed in between", () =>
    Effect.gen(function* beforeRepainting() {
      const session = yield* openShop;
      const { asked, button } = makeButton();

      button.show(renewal(Shop.RENEWAL_STEP));
      press(button.node, 2000);
      press(button.node, 2090);

      assert.strictEqual(boughtIn(session, renewAll(session, asked)), 1);
    })
  );

  it("does nothing more while Enter is held down", () => {
    const page = new EventTarget();

    vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
    vi.stubGlobal("document", { querySelector: () => new FakeElement() });
    Keyboard.listen({
      ask: () => {
        assert.fail("nothing is asked with a dialog open");
      },
      hands: {
        focusAt: vi.fn<() => void>(),
        focusNear: vi.fn<() => void>(),
        focused: () => Option.none(),
      },
    });

    const isStopped = (repeat: boolean) => {
      const event = Object.assign(new Event("keydown", { cancelable: true }), {
        key: "Enter",
        repeat,
      });

      page.dispatchEvent(event);

      return event.defaultPrevented;
    };

    assert.isFalse(isStopped(false));
    assert.isTrue(isStopped(true));
  });

  it("leaves the shop open whatever Escape does", () => {
    const html = FileSystem.readFileSync(
      new URL("../index.html", import.meta.url),
      "utf-8"
    );

    assert.match(html, /<dialog\s[^>]*id="choice"[^>]*closedby="none"/u);
  });

  it.effect("buys once however slow the page: even much later", () =>
    Effect.gen(function* longFrozen() {
      const session = yield* openShop;
      const { asked, button } = makeButton();

      button.show(renewal(Shop.RENEWAL_STEP));
      press(button.node, 2000);
      press(button.node, 3500);

      assert.strictEqual(boughtIn(session, renewAll(session, asked)), 1);
    })
  );

  it("ignores a second press that a busy page hears of late", () => {
    const { asked, button } = makeButton();

    button.show(renewal(Shop.RENEWAL_STEP));
    press(button.node, 2000);
    now = 2010;
    button.show(renewal(Shop.RENEWAL_STEP * 2));
    press(button.node, 2090, 2600);

    assert.strictEqual(asked.length, 1);
  });

  it("does not slow down undoing several times in a row", () => {
    const { asked, button } = makeButton();

    const undo = Option.some({
      intent: intents.Undoes.make({}),
      isReady: true,
      text: "Undo",
    });

    button.show(undo);

    for (const time of [2000, 2080, 2160]) {
      press(button.node, time);
      button.show(undo);
    }

    assert.strictEqual(asked.length, 3);
  });

  describe("on a button that rests each time it is shown", () => {
    const REST_MS = 1000;

    const leaving = Option.some({
      intent: intents.SkipsCard.make({}),
      isReady: true,
      restMs: REST_MS,
      text: "Go on without a card",
    });

    const removing = Option.some({
      intent: intents.RemovesCard.make({ kind: "Star" }),
      isReady: true,
      text: "Remove Star",
    });

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["clearTimeout", "setTimeout"] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([100, 200, 340, 400, 480, 600, 700, 800, 900])(
      "a second press %i ms later does not leave",
      (apart) => {
        const { asked, button } = makeButton();

        button.show(removing);
        press(button.node, 2000);
        button.show(leaving);
        press(button.node, 2000 + apart);

        assert.deepStrictEqual(asked, [
          intents.RemovesCard.make({ kind: "Star" }),
        ]);
      }
    );

    it("looks off until it can be pressed", () => {
      const { asked, button } = makeButton();

      button.show(leaving);
      vi.advanceTimersByTime(REST_MS - 1);
      assert.isTrue(looksOff(button));

      vi.advanceTimersByTime(1);
      assert.isFalse(looksOff(button));

      press(button.node, now + REST_MS + 1);
      assert.strictEqual(asked.length, 1);
    });

    it("rests again when it is shown again, saying the same", () => {
      const { asked, button } = makeButton();

      button.show(leaving);
      vi.advanceTimersByTime(REST_MS);
      now += REST_MS;
      button.show(leaving);
      assert.isTrue(looksOff(button));

      press(button.node, now + 400);
      assert.strictEqual(asked.length, 0);
    });

    it("does not make another action wait, nor changes it later", () => {
      const { asked, button } = makeButton();

      button.show(leaving);
      now += 100;
      button.show(
        Option.map(removing, (action) => ({ ...action, isReady: false }))
      );
      vi.advanceTimersByTime(REST_MS);
      assert.isTrue(looksOff(button));

      button.show(removing);
      assert.isFalse(looksOff(button));
      press(button.node, now + 400);
      assert.strictEqual(asked.length, 1);
    });
  });

  it.effect("removes or takes a single card", () =>
    Effect.gen(function* otherPurchases() {
      const session = yield* openShop;
      const [offered = "Moon"] = Run.offerOf(session.run.stage);

      for (const move of [
        cases.RemoveCard.make({ kind: "Star" }),
        cases.AddCard.make({ kind: offered }),
      ]) {
        const { session: after } = Option.getOrThrow(
          Session.play(session, move)
        );

        assert.isTrue(Option.isNone(Session.play(after, move)));
      }
    })
  );
});
