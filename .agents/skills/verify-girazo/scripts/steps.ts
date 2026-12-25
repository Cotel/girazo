/** What a person can do in the game, one sentence each. */
import { setTimeout as sleep } from "node:timers/promises";

import * as Rules from "./rules.ts";
import type { Page } from "./page.ts";

type Act = (page: Page, rest: string) => Promise<string | void>;

const namesIn = (text = "") =>
  text
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");

const movesIn = (page: Page, it: Awaited<ReturnType<Page["screen"]>>) =>
  page.saved(it)?.game.moves.length ?? null;

/** What a play changes. The tutorial has no saved game to count its moves. */
const tableOf = ({
  cards,
  dialog,
  double,
  points,
  price,
  turn,
}: Awaited<ReturnType<Page["screen"]>>) =>
  JSON.stringify([cards, dialog, double, points, price, turn]);

/** What to do as soon as the next play is under way, before it is over. */
const watching = new WeakMap<Page, () => Promise<void>>();

/** A press the game refuses changes nothing, and that is a failure here. */
const mustPlay = async (
  page: Page,
  what: string,
  act: () => Promise<void>
) => {
  const before = await page.screen();

  await act();
  await watching.get(page)?.();

  const after = await page.settle(before);

  const hasPlayed =
    movesIn(page, after) === null
      ? tableOf(after) !== tableOf(before)
      : movesIn(page, after) !== movesIn(page, before);

  if (!hasPlayed) {
    throw new Error(
      `The game did not take "${what}". ${after.viewer.replaceAll(/\s+/gu, " ") || after.message}`
    );
  }
};

/** Presses a button at the foot of the large copy of a card. */
const pressFoot = async (page: Page, which: "first" | "last") => {
  await page.waitForViewer();

  await page.pressIn(
    `#viewer .foot button:${which}-of-type`,
    "button on the large copy of the card"
  );
};

const isPinned = async (page: Page) => {
  const { hold, viewer } = await page.screen();

  return viewer !== "" && hold === "Pinned";
};

/** Opens the large copy for good, which on a desktop some cards never do. */
const consult = async (page: Page, card: string) => {
  await page.pressCard(await page.screen(), card);
  await page.passTime(0.3);

  return isPinned(page);
};

const isChoosing = (page: Page): Promise<boolean> =>
  page.evaluate(
    `document.getElementById("undo").ariaLabel === ${JSON.stringify(page.words.buttons.cancel)}`
  );

/** With a mouse, a card with a single option goes straight to choosing. */
const tiltWhileChoosing = async (page: Page) => {
  if (await isChoosing(page)) {
    await page.passTime(0.4);
    await page.pressIn("#tilt", "button to only tap the card");
  }
};

type Role = "payment" | "target";

/** The game says it aloud, and a card can be both. */
const hasRole = (page: Page, label: string, role: Role) => {
  const { chosen, chosenToPay, chosenToPayForItself } = page.words.state;

  return [role === "target" ? chosen : chosenToPay, chosenToPayForItself].some(
    (words) => label.includes(` ${words}`)
  );
};

const labelOf = async (page: Page, card: string) => {
  const it = await page.screen();

  return it.cards[page.placeOf(it, card)] ?? "";
};

/** From here the game may take a tap for a long press (380 ms in `gaze.ts`). */
const LONG_TAP_MS = 340;

const TAPS = 5;

/**
 * With the computer busy a tap can last too long, and then it only shows the
 * card. A person taps again; a short one that does nothing is a failure.
 */
const tapToChoose = async (page: Page, card: string) => {
  for (let taps = 0; taps < TAPS; taps += 1) {
    const before = await labelOf(page, card);
    const lasted = await page.pressCard(await page.screen(), card);

    await page.passTime(0.4);

    if (lasted < LONG_TAP_MS || (await labelOf(page, card)) !== before) {
      return;
    }
  }
};

const chooseCards = async (
  page: Page,
  cards: readonly string[],
  role: Role
) => {
  for (const card of cards) {
    // The game chooses by itself what leaves nothing to decide.
    if (!hasRole(page, await labelOf(page, card), role)) {
      await tapToChoose(page, card);
    }
  }
};

/**
 * The game decides what each card is chosen for: one that cannot be a target is
 * taken as payment. Confirming that would be another play than the one asked.
 */
const checkRole = async (
  page: Page,
  cards: readonly string[],
  role: Role
) => {
  for (const card of cards) {
    const label = await labelOf(page, card);

    if (!hasRole(page, label, role)) {
      throw new Error(
        `The game does not take ${card} as ${role}. It says: "${label}". Nothing was played: "press ${page.words.buttons.cancel}" leaves the choice`
      );
    }
  }
};

/** Presses, on the large copy, the option that takes that many cards. */
const pressOption = async (page: Page, card: string, amount: number) => {
  await page.waitForViewer();

  const options = await page.evaluate(
    "[...document.querySelectorAll('#viewer .rules .choice')].map((node) => node.tagName === 'BUTTON' ? '' : node.innerText.replaceAll(/\\s+/g, ' '))"
  );

  const option = options[amount - 1];

  if (option !== "") {
    throw new Error(
      option === undefined
        ? `${card} cannot choose ${amount} cards`
        : `${card} cannot do that now: ${option}`
    );
  }

  // The options and the word between them are siblings of different kinds.
  await page.pressIn(
    `#viewer .rules button.choice:nth-of-type(${1 + options.slice(0, amount - 1).filter((one: string) => one === "").length})`,
    `option of ${card}`
  );
};

const play: Act = async (page, rest) => {
  const [what = "", paying] = rest.split(/ pay /u);
  const [card = "", targets] = what.split(">").map((part) => part.trim());
  const chosen = namesIn(targets);

  await mustPlay(page, rest, async () => {
    const opened = await consult(page, card);

    if (chosen.length === 0) {
      await (opened ? pressFoot(page, "last") : tiltWhileChoosing(page));

      return;
    }

    if (opened) {
      await pressOption(page, card, chosen.length);
    } else if (!(await isChoosing(page))) {
      throw new Error(`${card} does not choose other cards now`);
    }

    await page.passTime(0.5);
    await chooseCards(page, chosen, "target");
    await chooseCards(page, namesIn(paying), "payment");
    await page.passTime(0.4);
    await checkRole(page, chosen, "target");
    await checkRole(page, namesIn(paying), "payment");
    await page.pressAction("advance");
  });
};

const tilt: Act = (page, card) =>
  mustPlay(page, `tilt ${card}`, async () => {
    await ((await consult(page, card))
      ? pressFoot(page, "first")
      : tiltWhileChoosing(page));
  });

const changeDeck =
  (group: "offer" | "own"): Act =>
  async (page, card) => {
    const kind = Rules.kindOf(card);
    const { cards, chooser } = page.words;
    const name = cards.names[kind];

    await mustPlay(page, card, async () => {
      await page.pressIn(
        `#choice .${group} button[aria-label="${name}"]`,
        `${card} among the cards to choose`
      );
      await page.passTime(0.5);
      await page.press(
        group === "offer" ? chooser.add(name) : chooser.remove(name)
      );
    });
  };

/** What cannot be undone stays off for a second, against double presses. */
const REST_MS = 1100;

const renew: Act = (page) =>
  mustPlay(page, "renew", async () => {
    await sleep(REST_MS);
    await page.pressIn("#choice .renew", "button for three other cards");
  });

const undo: Act = async (page) => {
  const { dialog } = await page.screen();
  const { undo: name, undoRemoval } = page.words.buttons;

  await mustPlay(page, "undo", () =>
    dialog === "choice"
      ? page.press(undoRemoval)
      : page.pressAction("undo", [name])
  );
};

const PANELS = {
  help: "#help",
  progress: "#progress-open",
  settings: "#sound",
};

const openPanel: Act = async (page, name) => {
  const selector = Object.entries(PANELS).find(([one]) => one === name)?.[1];

  if (selector === undefined) {
    throw new Error(`Panels: ${Object.keys(PANELS).join(", ")}`);
  }

  const { dialog } = await page.screen();

  // Between rounds the dialog covers the header and has its own button.
  await page.pressIn(
    dialog === "choice" && name === "progress" ? "#choice .opener" : selector,
    `button for ${name}`
  );
  await page.passTime(0.5);

  if ((await page.screen()).dialog === dialog) {
    throw new Error(`${name} did not open`);
  }
};

const close: Act = async (page) => {
  const { dialog, viewer } = await page.screen();
  const { buttons, progress, settings } = page.words;

  const names: Readonly<Record<string, string>> = {
    audio: settings.done,
    intro: buttons.play,
    progress: progress.back,
  };

  const name = names[dialog] ?? (viewer === "" ? undefined : buttons.close);

  if (name === undefined) {
    throw new Error("There is nothing to close");
  }

  if (dialog === "choice") {
    await page.moveAway();
  } else if (dialog === "" && !(await isPinned(page))) {
    // Only passing over the card: moving on is what closes it.
    await page.pressIn("#panel", "scoreboard");
  } else {
    await page.press(name);
  }

  await page.passTime(0.5);

  const after = await page.screen();

  const isStillOpen =
    dialog === "" || dialog === "choice"
      ? after.viewer !== ""
      : after.dialog === dialog;

  if (isStillOpen) {
    throw new Error("It did not close");
  }
};

const giveUp: Act = async (page) => {
  const { giveUp: name } = page.words.progress;

  await openPanel(page, "progress");
  await page.press(name);
  await page.passTime(0.6);

  const before = await page.screen();

  // The first press asks, and the second one, on the warning, does it.
  await page.press(name);

  const { dialog } = await page.settle(before);

  if (dialog !== "result") {
    throw new Error("Giving up did not end the game");
  }
};

const SLIDER_STEP = 5;

const MOTIONS = { full: "full", reduced: "reduced" } as const;

/** \`set music 40\`, \`set effects 0\`, \`set motion reduced\`. */
const set: Act = async (page, rest) => {
  const [what = "", value = ""] = rest.split(" ");
  const { settings } = page.words;

  if (what === "motion") {
    const isReducedBySystem = page.view.still;

    const name =
      value === "system"
        ? settings.system(isReducedBySystem)
        : settings[value === "reduced" ? MOTIONS.reduced : MOTIONS.full];

    await page.press(name);
    await page.passTime(0.3);

    return;
  }

  if (what !== "music" && what !== "effects") {
    throw new Error("Settings: music 0-100, effects 0-100, motion full|reduced|system");
  }

  await page.evaluate(`document.getElementById("volume-${what}").focus()`);
  await page.key("Home");

  for (let volume = 0; volume < Number(value); volume += SLIDER_STEP) {
    await page.key("ArrowRight");
  }

  await page.passTime(0.3);

  const shown = await page.evaluate(
    `document.getElementById("volume-${what}").getAttribute("aria-valuetext")`
  );

  if (shown !== settings.volume(Number(value))) {
    throw new Error(`${what} says "${shown}"`);
  }
};

const reload: Act = async (page) => {
  const before = await page.settle(await page.screen());

  await page.reload();
  await page.settle(null);

  const after = await page.screen();

  if (page.saved(before) === null) {
    return "The tutorial is not saved: it starts again";
  }

  if (
    after.save !== before.save ||
    JSON.stringify(page.seenOn(after)) !== JSON.stringify(page.seenOn(before))
  ) {
    throw new Error(
      `Reloading changed the game. Before: ${Rules.describe(page.seenOn(before))}. After: ${Rules.describe(page.seenOn(after))}`
    );
  }

  return "Same game after reloading";
};

const POSES: Readonly<Record<string, (card: Rules.SeenCard) => boolean>> = {
  ephemeral: (card) => card.ephemeral,
  free: (card) => !card.locked && card.frozen === 0,
  frozen: (card) => card.frozen > 0,
  locked: (card) => card.locked,
  tapped: (card) => !card.up,
  up: (card) => card.up,
};

/** \`expect points=20 multiplier=4 Cherry=tapped Star#2=up Eye=gone\` */
const expect: Act = async (page, rest) => {
  const it = await page.screen();
  const seen = page.seenOn(it);
  const game = page.saved(it);

  const facts: Readonly<Record<string, string>> = {
    cards: `${seen.table.length}`,
    dialog: it.dialog === "" ? "none" : it.dialog,
    goal: `${seen.goal}`,
    multiplier: `${seen.multiplier}`,
    points: `${seen.points}`,
    price: seen.price === 0 ? "free" : `${seen.price}`,
    turn: `${seen.turn}`,
    ...(game === null
      ? {}
      : {
          deck: `${game.run.deck.length}`,
          pile: `${game.run.round.drawPile.length}`,
          round: `${game.run.number}`,
          stage: Rules.stageOf(game),
          money: `${Rules.moneyOf(game) ?? "none"}`,
        }),
  };

  const wrong = rest
    .split(/\s+/u)
    .filter((part) => part !== "")
    .flatMap((part) => {
      const [name = "", due = ""] = part.split("=");
      const fact = facts[name];

      if (fact !== undefined) {
        return fact === due ? [] : [`${name} is ${fact}, not ${due}`];
      }

      if (due === "gone") {
        const kind = Rules.kindOf(name);

        return seen.table.some((card) => card.kind === kind)
          ? [`${name} is on the table`]
          : [];
      }

      const check = POSES[due];

      if (check === undefined) {
        throw new Error(
          `Cannot expect "${part}". Facts: ${Object.keys(facts).join(", ")}. Poses of a card: ${Object.keys(POSES).join(", ")}, gone`
        );
      }

      const card = seen.table[page.placeOf(it, name)];

      return card !== undefined && check(card)
        ? []
        : [`${card === undefined ? name : Rules.describeCard(card)} is not ${due}`];
    });

  if (wrong.length > 0) {
    throw new Error(`Expected otherwise: ${wrong.join("; ")}`);
  }

  return `As expected: ${rest}`;
};

const read: Act = async (page, text) => {
  const shown = (await page.screen()).said.replaceAll(/\s+/gu, " ");

  if (!shown.toLowerCase().includes(text.toLowerCase())) {
    throw new Error(`The screen does not say "${text}". It says: ${shown.slice(0, 500)}`);
  }

  return `The screen says "${text}"`;
};

/** Figures and ink go on for a while after a play can be understood. */
const AFTERGLOW_SECONDS = 1.2;

const shoot: Act = async (page, name) => {
  if (!/^[\w-]+$/u.test(name)) {
    throw new Error("A picture needs a plain name: shot after-cherry");
  }

  await page.passTime(AFTERGLOW_SECONDS);

  return page.capture(name);
};

const endTurn: Act = (page) =>
  mustPlay(page, "end-turn", () =>
    page.pressAction("advance", [
      page.words.buttons.endTurn,
      page.words.buttons.endRound,
    ])
  );

const FILM = { apart: 0.08, frames: 10 };

/** The page draws nothing while a picture is taken, so none is missed. */
const film: Act = async (page, rest) => {
  const [name = "", ...what] = rest.split(" ");

  watching.set(page, async () => {
    for (let frame = 0; frame < FILM.frames; frame += 1) {
      await page.capture(`${name}-${`${frame}`.padStart(2, "0")}`);
      await page.passTime(FILM.apart);
    }
  });

  try {
    const played = what.join(" ");

    await (played === "end-turn" ? endTurn(page, "") : play(page, played));
  } finally {
    watching.delete(page);
  }

  return `${FILM.frames} pictures, ${name}-00 to ${name}-${FILM.frames - 1}`;
};

const acting =
  (act: (page: Page) => Promise<void>): Act =>
  async (page) => {
    const before = await page.screen();

    await act(page);
    await page.settle(before);
  };

export const steps: Readonly<
  Record<string, { readonly act: Act; readonly help: string }>
> = {
  add: { act: changeDeck("offer"), help: "add CARD: between rounds, put an offered card in the deck" },
  close: { act: close, help: "close: the large copy or the panel that is open" },
  "end-turn": { act: endTurn, help: "end-turn" },
  expect: { act: expect, help: "expect FACT=VALUE... CARD=POSE...: fails if the screen says otherwise.\n      Facts: points goal turn price multiplier round stage money cards deck pile dialog.\n      Poses: up tapped frozen locked ephemeral free gone" },
  film: { act: film, help: "film NAME CARD [> CARD] [pay CARD], or film NAME end-turn: like play, with ten pictures on the way" },
  "give-up": { act: giveUp, help: "give-up: with its warning" },
  key: {
    act: (page, rest) => {
      const [name = "", again] = rest.split(" ");

      return acting(() =>
        page.key(name, again === undefined ? undefined : Number(again))
      )(page, "");
    },
    help: "key NAME [MS]: Tab, Enter, Escape, ArrowRight, 1-9, z, t. With MS, twice, that far apart",
  },
  look: { act: (page, card) => page.look(card), help: "look CARD: open its large copy without playing" },
  "new-game": {
    act: acting((page) => page.press(page.words.buttons.newGame)),
    help: "new-game: once the last one is over",
  },
  open: { act: openPanel, help: "open help|progress|settings" },
  play: { act: play, help: "play CARD [> CARD, CARD] [pay CARD, CARD]: use it, choosing those cards" },
  pick: {
    act: async (page, card) => {
      await page.pressIn(page.inShop(card), card);
      await page.passTime(0.5);
    },
    help: "pick CARD: between rounds, choose it without confirming",
  },
  press: {
    act: (page, name) => acting(() => page.press(name))(page, ""),
    help: "press NAME: anything else, by its accessible name",
  },
  read: { act: read, help: "read TEXT: fails if the screen does not say it" },
  reload: { act: reload, help: "reload: fails if the game is not the same afterwards" },
  remove: { act: changeDeck("own"), help: "remove CARD: between rounds, pay to take a card out of the deck" },
  renew: { act: renew, help: "renew: in the shop, pay to see three other cards" },
  set: { act: set, help: "set music|effects 0-100, set motion full|reduced|system (settings open)" },
  shot: { act: shoot, help: "shot NAME: save a picture of each view" },
  "skip-card": {
    act: (page) =>
      mustPlay(page, "skip-card", async () => {
        await sleep(REST_MS);
        await page.press(page.words.chooser.skip);
      }),
    help: "skip-card: in the shop, go on to the next round without a card",
  },
  "skip-tutorial": {
    act: acting((page) => page.press(page.words.tutorial.skip)),
    help: "skip-tutorial",
  },
  tilt: { act: tilt, help: "tilt CARD: only tap it, without its choice" },
  twice: {
    act: (page, rest) => {
      const [apart = "", ...name] = rest.split(" ");

      return acting(() => page.pressTwice(name.join(" "), Number(apart)))(page, "");
    },
    help: "twice MS NAME: like press, and again on the same spot that many milliseconds later",
  },
  undo: { act: undo, help: "undo: the last play, or the card just removed in the shop" },
};
