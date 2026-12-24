/** One open view: what it shows, and pressing things in it as a person does. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type * as SessionRules from "../../../../apps/web/src/session.ts";
import type * as Cdp from "./cdp.ts";
import * as Rules from "./rules.ts";
import * as Session from "./session.ts";

interface Button {
  readonly disabled: boolean;
  readonly name: string;
  readonly node: number;
  readonly pressed: boolean;
  readonly role: string;
}

interface Screen {
  readonly cards: readonly string[];
  readonly coach: string;
  readonly dialog: string;
  readonly double: string;
  readonly goal: string;
  readonly hold: string;
  readonly isTutorial: boolean;
  readonly message: string;
  readonly points: string;
  readonly price: string;
  /** All that can be read now: only the panel, if there is one. */
  readonly said: string;
  readonly save: string | null;
  readonly turn: string;
  readonly viewer: string;
  /** What the page takes up: a phone zooms out to fit one that is too wide. */
  readonly width: number;
}

const readScreen = `(() => {
  const by = (id) => document.getElementById(id);
  const text = (id) => {
    const node = by(id);
    return node === null || node.hidden ? "" : node.innerText.trim();
  };
  // One can open over another, in any order in the document.
  const front = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("dialog") ?? document.querySelector("dialog[open]");
  return {
    cards: [...document.querySelectorAll("#table button")].map((node) => node.getAttribute("aria-label") ?? ""),
    coach: text("coach"),
    dialog: front?.id ?? "",
    double: text("double"),
    goal: by("goal").textContent,
    hold: by("viewer").dataset.hold ?? "",
    isTutorial: !by("skip").hidden,
    message: text("message"),
    points: by("points").textContent,
    price: by("price").textContent,
    said: (front ?? by("game")).innerText,
    save: localStorage.getItem("girazo:partida"),
    turn: by("turn").textContent,
    viewer: text("viewer"),
    width: Math.max(document.documentElement.scrollWidth, innerWidth),
  };
})()`;

/**
 * Where to press this node: a point of it that nothing else covers. The press
 * itself is a real one, so a covered button fails here as it would for anyone.
 */
const findPoint = `function () {
  this.scrollIntoView({ block: "nearest", inline: "nearest" });
  const { height, left, top, width } = this.getBoundingClientRect();
  let over = null;
  for (const down of [0.5, 0.25, 0.75, 0.1, 0.9]) {
    for (const across of [0.5, 0.25, 0.75, 0.1, 0.9]) {
      const x = left + width * across, y = top + height * down;
      const hit = document.elementFromPoint(x, y);
      if (hit !== null && (this.contains(hit) || (this.labels !== undefined && [...this.labels].some((label) => label.contains(hit))))) return { x, y };
      over ??= hit;
    }
  }
  return { over: over === null ? "it is off the screen" : "covered by " + (over.closest("#viewer, dialog")?.id || over.closest("[id]")?.id || over.tagName) };
}`;

const ROLES = new Set(["button", "radio", "slider"]);

// The corner of the table, away from every card and button.
const AWAY = { x: 2, y: 2 };

const figure = (text: string) => Number(/\d+/u.exec(text)?.[0] ?? 0);

export const make = async (
  cdp: Cdp.Cdp,
  session: Session.SessionFile,
  view: Session.ViewFile
) => {
  const words = Rules.catalogs[view.language];

  const { sessionId } = await cdp.send("Target.attachToTarget", {
    flatten: true,
    targetId: view.targetId,
  });

  const errors = new Set<string>();

  const mine =
    (listener: (params: any) => void) =>
    (params: any, from: string | undefined) => {
      if (from === sessionId) {
        listener(params);
      }
    };

  // Both tell on connecting what happened before, since the page was loaded.
  cdp.on(
    "Runtime.consoleAPICalled",
    mine(({ args, type }) => {
      if (type === "error" || type === "assert") {
        errors.add(
          args
            .map((one: any) => one.value ?? one.description ?? "")
            .join(" ")
            .slice(0, 400)
        );
      }
    })
  );
  cdp.on(
    "Runtime.exceptionThrown",
    mine(({ exceptionDetails: { exception, text } }) => {
      errors.add(`${text} ${exception?.description ?? ""}`.slice(0, 400));
    })
  );
  cdp.on(
    "Log.entryAdded",
    mine(({ entry }) => {
      if (entry.level === "error") {
        errors.add(`${entry.text} ${entry.url ?? ""}`.trim());
      }
    })
  );

  const send = (method: string, params = {}) =>
    cdp.send(method, params, sessionId);

  await Promise.all(
    ["Runtime.enable", "Log.enable", "Page.enable", "Accessibility.enable"].map(
      (method) => send(method)
    )
  );

  const evaluate = async (expression: string) => {
    const { exceptionDetails, result } = await send("Runtime.evaluate", {
      awaitPromise: true,
      expression,
      returnByValue: true,
    });

    if (exceptionDetails !== undefined) {
      throw new Error(
        exceptionDetails.exception?.description ?? exceptionDetails.text
      );
    }

    return result.value;
  };

  const screen = (): Promise<Screen> => evaluate(readScreen);

  const excess = ({ width }: Screen) =>
    width - Session.SIZES[view.phone ? "phone" : "desktop"].width;

  const seenOn = (it: Screen): Rules.Seen => ({
    goal: figure(it.goal),
    multiplier: it.double === "" ? 1 : figure(it.double),
    points: Number(it.points),
    price: it.price === words.scoreboard.free ? 0 : Number(it.price),
    table: it.cards.map((label) => Rules.readLabel(label, view.language)),
    turn: figure(it.turn),
  });

  /** The tutorial is not saved: the save then is of the game that waits. */
  const saved = (it: Screen): SessionRules.Session | null =>
    it.isTutorial || it.dialog === "farewell" || it.save === null
      ? null
      : Rules.open(it.save);

  const passTime = async (seconds: number) => {
    const from = await evaluate("verifyFrames.time()");
    const stopAt = Date.now() + 1000 * (seconds * 8 + 25);

    while ((await evaluate("verifyFrames.time()")) - from < seconds) {
      if (Date.now() > stopAt) {
        throw new Error("The page has stopped drawing");
      }

      await sleep(60);
    }
  };

  /**
   * Waits for the animations of what was just done. Then the screen has to say
   * what the rules say: figures still flying get a while, and no more.
   */
  const settle = async (before: Screen | null) => {
    // An intent goes through a queue before it is saved.
    await sleep(120);

    const now = await screen();
    const [older, newer] = [before === null ? null : saved(before), saved(now)];

    await passTime(
      older === null || newer === null
        ? 2.4
        : Rules.secondsBetween(older, newer)
    );

    const stopAt = Date.now() + 6000;

    while (true) {
      const it = await screen();
      const game = saved(it);

      const wrong =
        game === null ? [] : Rules.differences(seenOn(it), Rules.seen(game));

      if (wrong.length === 0) {
        return it;
      }

      if (Date.now() > stopAt) {
        throw new Error(
          `The screen does not show what the rules say. ${wrong.join("; ")}`
        );
      }

      await sleep(200);
    }
  };

  const buttons = async (): Promise<readonly Button[]> => {
    const { nodes } = await send("Accessibility.getFullAXTree");

    return nodes
      .filter((node: any) => !node.ignored && ROLES.has(node.role?.value))
      .map((node: any) => {
        const property = (name: string) =>
          node.properties?.find((one: any) => one.name === name)?.value.value;

        return {
          disabled: property("disabled") === true,
          name: node.name?.value ?? "",
          node: node.backendDOMNodeId,
          pressed:
            property("pressed") === "true" || property("checked") === "true",
          role: node.role.value,
        };
      });
  };

  const pointOf = async (node: number, name: string) => {
    const { object } = await send("DOM.resolveNode", { backendNodeId: node });

    const { result } = await send("Runtime.callFunctionOn", {
      functionDeclaration: findPoint,
      objectId: object.objectId,
      returnByValue: true,
    });

    if (result.value.over !== undefined) {
      const isInTheWay = /by (?:viewer|audio|intro|progress)$/u.test(
        result.value.over
      );

      throw new Error(
        `"${name}" cannot be pressed: ${result.value.over}${isInTheWay ? '. The step "close" takes it away' : ""}`
      );
    }

    return result.value as { x: number; y: number };
  };

  const mouse = (type: string, at: { x: number; y: number }, more = {}) =>
    send("Input.dispatchMouseEvent", { ...at, ...more, type });

  /** Says how many milliseconds the page felt the finger or the button down. */
  const pressNode = async (node: number, name: string): Promise<number> => {
    const at = await pointOf(node, name);

    if (view.phone) {
      await evaluate(`(() => {
        let from = 0;
        const options = { capture: true, once: true };
        globalThis.verifyTap = 0;
        addEventListener("pointerdown", () => { from = performance.now(); }, options);
        addEventListener("pointerup", () => { globalThis.verifyTap = performance.now() - from; }, options);
      })()`);

      // Waiting for the first to be answered would make it a long press, which
      // in this game is something else.
      await Promise.all([
        send("Input.dispatchTouchEvent", {
          touchPoints: [at],
          type: "touchStart",
        }),
        send("Input.dispatchTouchEvent", { touchPoints: [], type: "touchEnd" }),
      ]);

      return evaluate("globalThis.verifyTap");
    }

    const button = { button: "left", clickCount: 1 };

    await mouse("mouseMoved", at);
    await mouse("mousePressed", at, button);
    await mouse("mouseReleased", at, button);
    // Left there, the mouse would keep a large copy of the card open.
    await mouse("mouseMoved", AWAY);

    return 0;
  };

  /**
   * Presses the same spot again that many milliseconds later, whatever is there
   * by then. Neither press waits for an answer: that would add to the time.
   */
  const pressTwice = async (name: string, apart: number) => {
    const { node } = await named(name);
    const at = await pointOf(node, name);

    const tap = (clickCount: number) => {
      const button = { button: "left", clickCount };

      return view.phone
        ? [
            send("Input.dispatchTouchEvent", {
              touchPoints: [at],
              type: "touchStart",
            }),
            send("Input.dispatchTouchEvent", {
              touchPoints: [],
              type: "touchEnd",
            }),
          ]
        : [
            mouse("mousePressed", at, button),
            mouse("mouseReleased", at, button),
          ];
    };

    if (!view.phone) {
      await mouse("mouseMoved", at);
    }

    const first = tap(1);

    await sleep(apart);
    // Half a second is what computers take for a double click.
    await Promise.all([...first, ...tap(apart < 500 ? 2 : 1)]);

    if (!view.phone) {
      await mouse("mouseMoved", AWAY);
    }
  };

  const nodeOf = async (selector: string) => {
    const { root } = await send("DOM.getDocument", { depth: 0 });

    const { nodeId } = await send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });

    if (nodeId === 0) {
      return null;
    }

    const { node } = await send("DOM.describeNode", { nodeId });

    return node.backendNodeId as number;
  };

  const named = async (name: string) => {
    const all = await buttons();
    const wanted = name.toLowerCase();

    const found =
      all.find((one) => one.name.toLowerCase() === wanted) ??
      all.find((one) => one.name.toLowerCase().startsWith(wanted));

    if (found === undefined) {
      throw new Error(
        `Nothing to press is called "${name}". There is: ${all.map((one) => one.name.split(".")[0]).join(" | ")}`
      );
    }

    if (found.disabled) {
      throw new Error(`"${found.name}" is not available now`);
    }

    return found;
  };

  const press = async (name: string) => {
    const { node } = await named(name);

    await pressNode(node, name);
  };

  /** One of the two buttons of the table, if it says what is expected. */
  const pressAction = async (
    id: "advance" | "undo",
    expected?: readonly string[]
  ) => {
    const { isReady, name } = await evaluate(
      `(() => { const node = document.getElementById("${id}"); return { isReady: !node.hidden && node.getAttribute("aria-disabled") !== "true", name: node.ariaLabel ?? node.innerText }; })()`
    );

    if (!isReady || (expected !== undefined && !expected.includes(name))) {
      throw new Error(
        `Cannot do that now: the button says "${name}"${isReady ? "" : " and is not ready"}`
      );
    }

    await press(name);
  };

  const pressIn = async (selector: string, what: string) => {
    const node = await nodeOf(selector);

    if (node === null) {
      throw new Error(`There is no ${what} on the screen now`);
    }

    return pressNode(node, what);
  };

  /** Which button of the table is this card: `Star`, or `Star#2` for the next. */
  const placeOf = (it: Screen, wanted: string) => {
    const [name = "", copy = "1"] = wanted.split("#");
    const kind = Rules.kindOf(name);

    const place = seenOn(it)
      .table.map((card, index) => ({ card, index }))
      .filter(({ card }) => card.kind === kind)[Number(copy) - 1];

    if (place === undefined) {
      throw new Error(
        `${wanted} is not on the table: ${seenOn(it).table.map(Rules.describeCard).join(", ")}`
      );
    }

    return place.index;
  };

  const pressCard = (it: Screen, wanted: string) =>
    pressIn(`#table button:nth-of-type(${placeOf(it, wanted) + 1})`, wanted);

  const inShop = (wanted: string) =>
    `#choice button[aria-label="${words.cards.names[Rules.kindOf(wanted)]}"]`;

  /** Between rounds, a finger shows a card for as long as it stays down. */
  const lookInShop = async (wanted: string) => {
    const node = await nodeOf(inShop(wanted));

    if (node === null) {
      throw new Error(`${wanted} is neither offered nor in the deck`);
    }

    const at = await pointOf(node, wanted);

    await (view.phone
      ? send("Input.dispatchTouchEvent", {
          touchPoints: [at],
          type: "touchStart",
        })
      : mouse("mouseMoved", at));
  };

  /** Lifts the finger, or takes the mouse away. */
  const moveAway = () =>
    view.phone
      ? send("Input.dispatchTouchEvent", { touchPoints: [], type: "touchEnd" })
      : mouse("mouseMoved", AWAY);

  const look = async (wanted: string) => {
    const it = await screen();

    if (it.dialog === "choice") {
      await lookInShop(wanted);
    } else if (view.phone) {
      await pressCard(it, wanted);
    } else {
      const node = await nodeOf(
        `#table button:nth-of-type(${placeOf(it, wanted) + 1})`
      );

      await mouse("mouseMoved", await pointOf(node ?? 0, wanted));
    }

    // In the shop the phone waits for a long press.
    await passTime(it.dialog === "choice" && view.phone ? 1.2 : 0.6);

    if ((await screen()).viewer === "") {
      throw new Error(`Looking at ${wanted} does not show its large copy`);
    }
  };

  /** A browser without fonts draws everything but the letters, and says so to nobody. */
  const drawsLetters = (): Promise<boolean> =>
    evaluate(`document.fonts.ready.then(() => {
      const canvas = document.createElement("canvas");
      const brush = canvas.getContext("2d");
      brush.font = "40px " + getComputedStyle(document.body).getPropertyValue("--marker");
      brush.fillText("A4", 10, 60);
      return brush.getImageData(0, 0, 100, 100).data.some((value) => value > 0);
    })`);

  /** The large copy only answers after a moment, against double taps. */
  const waitForViewer = () => passTime(0.5);

  /** Nothing is drawn between commands: see the frames of the keeper. */
  const rest = () => evaluate("verifyFrames.hold()");

  const capture = async (name: string) => {
    const folder = join(Session.folderOf(session.name), "shots");
    const path = join(folder, `${name}-${view.name}.png`);

    mkdirSync(folder, { recursive: true });
    await evaluate("verifyFrames.hold()");

    try {
      // The frame already on its way has to end first.
      await sleep(200);

      const { data } = await send("Page.captureScreenshot", { format: "png" });

      writeFileSync(path, Buffer.from(data, "base64"));
    } finally {
      await evaluate("verifyFrames.release()");
    }

    return path;
  };

  /** With `again`, pressed a second time that many milliseconds later. */
  const key = async (name: string, again?: number) => {
    const codes: Readonly<Record<string, number>> = {
      ArrowDown: 40,
      ArrowLeft: 37,
      ArrowRight: 39,
      ArrowUp: 38,
      End: 35,
      Enter: 13,
      Escape: 27,
      Home: 36,
      Tab: 9,
    };

    const text = name === "Enter" ? "\r" : name.length === 1 ? name : undefined;

    const event = {
      key: name,
      windowsVirtualKeyCode: codes[name] ?? name.toUpperCase().codePointAt(0),
      ...(text === undefined ? {} : { text }),
    };

    const strike = () =>
      ["keyDown", "keyUp"].map((type) =>
        send("Input.dispatchKeyEvent", { ...event, type })
      );

    const first = strike();

    if (again !== undefined) {
      await sleep(again);
      await Promise.all(strike());
    }

    await Promise.all(first);
  };

  const reload = async () => {
    errors.clear();
    await send("Page.reload");
    await sleep(300);

    for (let waited = 0; waited < 40_000; waited += 100) {
      const isReady = await evaluate(
        "document.readyState === 'complete' && document.querySelectorAll('#table button').length > 0"
      ).catch(() => false);

      if (isReady) {
        return;
      }

      await sleep(100);
    }

    throw new Error("The table did not come back after reloading");
  };

  await evaluate("verifyFrames.release()");

  return {
    buttons,
    capture,
    drawsLetters,
    errors: () => [...errors],
    evaluate,
    excess,
    inShop,
    key,
    look,
    moveAway,
    name: view.name,
    nodeOf,
    passTime,
    placeOf,
    press,
    pressAction,
    pressCard,
    pressIn,
    pressTwice,
    reload,
    rest,
    saved,
    screen,
    seenOn,
    settle,
    view,
    waitForViewer,
    words,
  };
};

export type Page = Awaited<ReturnType<typeof make>>;
