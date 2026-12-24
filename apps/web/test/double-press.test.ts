import * as FileSystem from "node:fs";

import { afterEach, assert, beforeEach, describe, it } from "@effect/vitest";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Effect, Option, Schema } from "effect";
import { vi } from "vitest";

import * as ActionButton from "../src/screen/action-button.ts";
import * as Session from "../src/session.ts";
import * as View from "../src/view.ts";

const { cases } = Move.MoveSchema;

const intents = View.IntentSchema.cases;

/** Only what a button needs: these tests run without a browser. */
class FakeElement extends EventTarget {
  append() {
    return this;
  }

  replaceChildren() {
    return this;
  }

  setAttribute() {
    return this;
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
    const { button } = makeButton();

    const enter = (repeat: boolean) => {
      const event = Object.assign(new Event("keydown", { cancelable: true }), {
        key: "Enter",
        repeat,
      });

      button.node.dispatchEvent(event);

      return event.defaultPrevented;
    };

    assert.isFalse(enter(false));
    assert.isTrue(enter(true));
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
