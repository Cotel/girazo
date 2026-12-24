#!/usr/bin/env bun
/** Opens Girazo in a browser, plays it and proves what happened. */
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import * as Cdp from "./scripts/cdp.ts";
import * as Find from "./scripts/find.ts";
import * as Keeper from "./scripts/keeper.ts";
import * as Page from "./scripts/page.ts";
import * as Rules from "./scripts/rules.ts";
import * as Session from "./scripts/session.ts";
import { steps } from "./scripts/steps.ts";

// Drawn without a graphics card, more than two leave none of them moving.
const MOST_SESSIONS = 2;

const HELP = `girazo.ts launch [--views desktop,phone] [--target single|file|dev|web] [game]
  with --target web: --at URL for a copy of the site, and --send-games to let the
    games reach its history (only for the check after publishing)
  game (one of them; without any, a first visit, which opens the tutorial):
    --table "Cherry,Bow,Flower:tapped" [--turn 2-3 --points 10-14 --price 2 ...]
    --save FILE     a saved game: the text the browser keeps
    --old NAME      a game saved under older rules (--old list)
    --seed N        a new game with that luck
    --locks         with --table or --seed, under the rules that had locks
  views: desktop, phone or small (320 px), then -en for English and -still for reduced motion
girazo.ts find   the options of a table, to save the game without opening it
girazo.ts do "STEP" "STEP"...   [--only VIEW]
girazo.ts state | doctor | stop   [--session NAME]

Table: --table --deck --offer --round --turn --points --price --multiplier --cards --money
       --stage ${Find.STAGES.join("|")} --seconds 40
Poses in --table: up (if none is given), tapped, frozen, locked, ephemeral, any
Steps:
${Object.values(steps)
  .map(({ help }) => `  ${help}`)
  .join("\n")}`;

const text = { type: "string" } as const;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    at: text,
    help: { short: "h", type: "boolean" },
    locks: { type: "boolean" },
    old: text,
    only: text,
    out: text,
    save: text,
    seconds: text,
    seed: text,
    "send-games": { type: "boolean" },
    session: text,
    target: text,
    views: text,
    ...Object.fromEntries(Find.NAMES.map((name) => [name, text])),
  },
});

const options = values as Readonly<Record<string, string | undefined>>;

const [command = "help", ...rest] = positionals;

const say = (line: string) => console.log(line);

const short = (path: string) => relative(process.cwd(), path);

interface OldSave {
  readonly game: unknown;
  readonly points: number;
  readonly table: readonly string[];
  readonly why: string;
}

const oldSaves: Readonly<Record<string, OldSave>> = JSON.parse(
  readFileSync(join(import.meta.dirname, "old-saves.json"), "utf-8")
);

const openOld = (name: string) => {
  const old = oldSaves[name];

  if (old === undefined) {
    throw new Error(
      `Old games:\n${Object.entries(oldSaves)
        .map(([one, { why }]) => `  ${one}: ${why}`)
        .join("\n")}`
    );
  }

  const saveText = JSON.stringify({ game: old.game, hasGivenUp: false });
  const { points, table } = Rules.seen(Rules.open(saveText));
  const shown = table.map(Rules.describeCard);

  // What it showed under the rules it was played with, written down then.
  const wasPlain = shown.map((card) => card.replace(/ \((?!tapped).*/u, ""));

  if (points !== old.points || wasPlain.join() !== old.table.join()) {
    throw new Error(
      `The old game "${name}" has changed. It was ${old.points} points and ${old.table.join(", ")}; now ${points} and ${shown.join(", ")}`
    );
  }

  return saveText;
};

const search = () => {
  const from = performance.now();
  const wanted = Find.wantedFrom(options, values["locks"] === true);
  const found = Find.find(wanted);

  if (found === null) {
    throw new Error(
      `No legal game reached that table in ${wanted.seconds} s. Ask for less (a range of points, no turn), or give it longer with --seconds`
    );
  }

  const { game, run } = found.session;

  say(
    `Found in ${((performance.now() - from) / 1000).toFixed(1)} s: seed ${game.seed}, ${game.moves.length} moves, round ${run.number}/8 (${Rules.stageOf(found.session)})`
  );
  say(`  ${Rules.describe(Rules.seen(found.session))}`);

  return Rules.write(found.session);
};

const gameAsked = () => {
  if (options["save"] !== undefined) {
    return Rules.readSave(options["save"]);
  }

  if (options["old"] !== undefined) {
    return openOld(options["old"]);
  }

  if (options["seed"] !== undefined) {
    return JSON.stringify({
      game: Find.dealt(Number(options["seed"]), values["locks"] === true),
      hasGivenUp: false,
    });
  }

  return Find.NAMES.some((name) => options[name] !== undefined)
    ? search()
    : null;
};

const viewOf = (name: string): Omit<Session.ViewFile, "targetId"> => {
  const [device, ...traits] = name.trim().split("-");

  if (
    (device !== "desktop" && device !== "phone" && device !== "small") ||
    traits.some((trait) => !["en", "es", "still"].includes(trait))
  ) {
    throw new Error(
      `"${name}" is not a view. For example: desktop, phone, small, desktop-en, phone-en-still`
    );
  }

  return {
    device,
    language: traits.includes("en") ? "en" : "es",
    name: name.trim(),
    phone: device !== "desktop",
    still: traits.includes("still"),
  };
};

interface Open {
  readonly cdp: Cdp.Cdp;
  readonly pages: readonly Page.Page[];
  readonly session: Session.SessionFile;
}

const attach = async (session: Session.SessionFile): Promise<Open> => {
  if (!Session.isAlive(session.browser)) {
    throw new Error(
      `The browser of "${session.name}" is gone. Run "stop" and launch again`
    );
  }

  // It holds the size of each view, and keeps the games from being sent.
  if (!Session.isAlive(session.keeper)) {
    throw new Error(
      `The keeper of "${session.name}" is gone. Run "stop" and launch again`
    );
  }

  const cdp = await Cdp.connect(session.devtools);

  const views = session.views.filter(
    ({ name }) => options["only"] === undefined || options["only"] === name
  );

  if (views.length === 0) {
    throw new Error(
      `No view "${options["only"]}". There is: ${session.views.map(({ name }) => name).join(", ")}`
    );
  }

  const pages = await Promise.all(
    views.map((view) => Page.make(cdp, session, view))
  );

  return { cdp, pages, session };
};

const leave = async ({ cdp, pages }: Open) => {
  await Promise.allSettled(pages.map((page) => page.rest()));
  cdp.close();
};

const checkErrors = (pages: readonly Page.Page[]) => {
  const all = pages.flatMap((page) =>
    page.errors().map((error) => `${page.name}: ${error}`)
  );

  if (all.length > 0) {
    throw new Error(`Errors in the console:\n  ${all.join("\n  ")}`);
  }
};

const checkLetters = async (pages: readonly Page.Page[]) => {
  for (const page of pages) {
    if (!(await page.drawsLetters())) {
      throw new Error(
        `This browser draws no letters: it has no fonts. Give it a FONTCONFIG_FILE in ${Session.computerFile}`
      );
    }
  }
};

const tell = async (page: Page.Page) => {
  const it = await page.screen();
  const game = page.saved(it);

  const where =
    game === null
      ? "tutorial"
      : `round ${game.run.number}/8 (${Rules.stageOf(game)})`;

  return {
    extra: [
      it.dialog === "" ? "" : `dialog ${it.dialog}`,
      it.viewer === "" ? "" : `large copy: ${it.viewer.replaceAll(/\s+/gu, " ")}`,
      it.coach === "" ? it.message : it.coach,
      page.excess(it) > 0 ? `WIDER than the screen by ${page.excess(it)} px` : "",
    ].filter((line) => line !== ""),
    line: `${where} · ${Rules.describe(page.seenOn(it))}`,
  };
};

const state = async ({ pages, session }: Open) => {
  for (const page of pages) {
    await page.settle(null);

    const { extra, line } = await tell(page);

    say(`${page.name}: ${line}`);

    for (const more of extra) {
      say(`  ${more.replaceAll("\n", " ")}`);
    }

    say(
      `  buttons: ${(await page.buttons())
        .map(
          ({ disabled, name, pressed }) =>
            `${name.split(".")[0]}${pressed ? " (chosen)" : ""}${disabled ? " (off)" : ""}`
        )
        .join(" | ")}`
    );
    Session.note(session.name, { state: line, view: page.name });
  }

  checkErrors(pages);
};

const doctor = async (open: Open) => {
  const { pages, session } = open;

  say(
    `${session.name}: ${session.target} at ${session.url}, browser ${session.browser.pid}${session.server === null ? "" : `, server ${session.server.pid}`}`
  );

  if (session.server !== null && !Session.isAlive(session.server)) {
    throw new Error("Its server is gone. Launch again");
  }

  if ((session.target === "single" || session.target === "file") && session.sources !== Keeper.sourcesNow()) {
    throw new Error(
      "The game has changed since this was built. Stop and launch again"
    );
  }

  if (session.target === "web") {
    say(
      "This is the published game: if it is not this same version, the rules of this checkout may differ"
    );
  }

  await checkLetters(pages);

  for (const page of pages) {
    const it = await page.settle(null);

    if (page.excess(it) > 0) {
      throw new Error(
        `${page.name} is ${page.excess(it)} px wider than its screen: it scrolls sideways`
      );
    }

    say(`${page.name}: ready, and the screen says what the rules say`);
  }

  checkErrors(pages);
  say("No errors in the console");
};

const doSteps = async ({ pages, session }: Open) => {
  for (const sentence of rest) {
    const [verb = "", ...words] = sentence.trim().split(" ");
    const step = steps[verb];

    if (step === undefined) {
      throw new Error(
        `"${verb}" is not a step. Steps: ${Object.keys(steps).join(", ")}`
      );
    }

    const from = performance.now();

    const results = await Promise.allSettled(
      pages.map(async (page) => {
        const said = await step.act(page, words.join(" "));
        const { extra, line } = await tell(page);

        return { extra, line, said };
      })
    );

    say(`> ${sentence} (${((performance.now() - from) / 1000).toFixed(1)} s)`);

    let hasFailed = false;

    for (const [index, result] of results.entries()) {
      const view = pages[index]?.name ?? "";

      if (result.status === "rejected") {
        hasFailed = true;
        say(`  FAILED ${view}: ${result.reason.message}`);
        Session.note(session.name, {
          failed: result.reason.message,
          step: sentence,
          view,
        });
        await pages[index]?.capture(`failed-${verb}`).catch(() => null);
      } else {
        const { extra, line, said } = result.value;
        const told = verb === "shot" && said ? short(said) : said;

        say(`  ${view}: ${told ?? line}`);

        if (verb === "look" || verb === "open") {
          say(`    ${extra.join(" / ").replaceAll("\n", " ")}`);
        }

        Session.note(session.name, {
          said: told,
          state: line,
          step: sentence,
          view,
        });
      }
    }

    checkErrors(pages);

    if (hasFailed) {
      throw new Error(`"${sentence}" failed: the steps after it were not done`);
    }
  }
};

const launch = async () => {
  const target = options["target"] ?? "single";
  const running = Session.live();

  if (!Keeper.TARGETS.includes(target)) {
    throw new Error(`Targets: ${Keeper.TARGETS.join(", ")}`);
  }

  const at = options["at"] ?? null;
  const sendsGames = values["send-games"] === true;

  if (target !== "web" && (at !== null || sendsGames)) {
    throw new Error("--at and --send-games go with --target web");
  }

  if (running.length >= MOST_SESSIONS) {
    throw new Error(
      `${running.map(({ name }) => name).join(" and ")} are running, and more would leave none moving. Stop one`
    );
  }

  const stamp = new Date().toISOString().replaceAll(/[-:]/gu, "").slice(0, 15);
  const name = options["session"] ?? `${stamp}-${process.pid}`;
  const folder = Session.folderOf(name);

  if (!/^[\w-]+$/u.test(name) || existsSync(folder)) {
    throw new Error(`"${name}" is taken or is not a plain name`);
  }

  const views = (options["views"] ?? "desktop,phone").split(",").map(viewOf);
  const saveText = gameAsked();
  const order: Keeper.Order = { at, name, saveText, sendsGames, target, views };

  mkdirSync(folder, { recursive: true });
  Session.note(name, { launch: { sendsGames, target, views: views.map((view) => view.name) } });

  if (saveText !== null) {
    writeFileSync(join(folder, "start.json"), saveText);
  }

  writeFileSync(join(folder, "order.json"), JSON.stringify(order));

  const log = openSync(join(folder, "processes.log"), "a");

  const keeper = spawn(
    process.execPath,
    [import.meta.filename, "keep", "--session", name],
    { detached: true, stdio: ["ignore", log, log] }
  );

  let hasEnded = false;

  keeper.once("exit", () => {
    hasEnded = true;
  });
  keeper.unref();

  while (Session.load(name) === null) {
    if (hasEnded) {
      throw new Error(
        `It did not start:\n${readFileSync(join(folder, "processes.log"), "utf-8").split("\n").filter((line) => !/^\s*(?:at .*)?$/u.test(line)).slice(-8).join("\n")}`
      );
    }

    await sleep(100);
  }

  const session = Session.pick(name);

  say(`Session ${name}, evidence in ${short(folder)}`);

  const open = await attach(session);

  try {
    await checkLetters(open.pages);
    await state(open);

    for (const page of open.pages) {
      const { save } = await page.screen();

      // The game quietly starts another when it cannot take a save.
      if (
        saveText !== null &&
        (save === null ||
          Rules.open(save).game.seed !== Rules.open(saveText).game.seed)
      ) {
        throw new Error(`${page.name} did not open the game it was given`);
      }
    }
  } finally {
    await leave(open);
  }
};

const stop = async () => {
  const session = Session.pick(options["session"]);

  await Session.end(session.keeper, { group: false });

  // Only if the keeper could not do it: it was killed, for one.
  for (const left of [session.browser, session.server]) {
    if (left !== null) {
      await Session.end(left, { group: true });
    }
  }

  say(
    `Stopped ${session.name}. The evidence stays in ${short(Session.folderOf(session.name))}`
  );
};

const withPages = async (work: (open: Open) => Promise<void>) => {
  const open = await attach(Session.pick(options["session"]));

  try {
    await work(open);
  } finally {
    await leave(open);
  }
};

const commands: Readonly<Record<string, () => Promise<void> | void>> = {
  do: () => withPages(doSteps),
  doctor: () => withPages(doctor),
  find: () => {
    const saveText = search();
    const folder = join(Session.root, "saves");
    const out = options["out"] ?? join(folder, `${Date.now()}.json`);

    mkdirSync(folder, { recursive: true });
    writeFileSync(out, saveText);
    say(`Saved in ${short(out)}: open it with launch --save`);
  },
  help: () => say(HELP),
  keep: () => {
    const name = options["session"] ?? "";

    return Keeper.keep(
      JSON.parse(readFileSync(join(Session.folderOf(name), "order.json"), "utf-8"))
    );
  },
  launch,
  state: () => withPages(state),
  stop,
};

const run = values.help === true ? commands["help"] : commands[command];

try {
  if (run === undefined) {
    throw new Error(`"${command}" is not a command.\n${HELP}`);
  }

  await run();
  process.exit(0);
} catch (error) {
  console.error(`FAILED: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
