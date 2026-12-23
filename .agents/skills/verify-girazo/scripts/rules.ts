/** What the rules say of a saved game, and what a screen shows, in one shape. */
import { readFileSync } from "node:fs";

import { Effect, Option, Schema } from "effect";

import * as Beats from "../../../../apps/web/src/beats.ts";
import { en } from "../../../../apps/web/src/language/en.ts";
import { es } from "../../../../apps/web/src/language/es.ts";
import * as Session from "../../../../apps/web/src/session.ts";
import * as Card from "../../../../packages/rules/src/card.ts";
import * as Round from "../../../../packages/rules/src/round.ts";
import * as Run from "../../../../packages/rules/src/run.ts";

export const catalogs = { en, es };

export type Language = keyof typeof catalogs;

export interface SeenCard {
  readonly ephemeral: boolean;
  /** Last turn it stays frozen, or 0. */
  readonly frozen: number;
  readonly kind: Card.Kind;
  readonly locked: boolean;
  readonly up: boolean;
}

export interface Seen {
  readonly goal: number;
  readonly multiplier: number;
  readonly points: number;
  /** 0 while one card may be straightened for free. */
  readonly price: number;
  readonly table: readonly SeenCard[];
  readonly turn: number;
}

const SavedText = Schema.fromJsonString(Session.SaveSchema);

const decode = Schema.decodeUnknownSync(SavedText);

const encode = Schema.encodeSync(SavedText);

/** The game does this when it loads, but it hides a refusal: this does not. */
export const open = (text: string): Session.Session => {
  const save = decode(text);

  const session = Effect.runSync(Session.resume(Option.some(save)));

  if (
    session.game.seed !== save.game.seed ||
    session.game.moves.length !== save.game.moves.length
  ) {
    throw new Error(
      "The rules refuse this saved game: a move in it is not legal"
    );
  }

  return session;
};

export const readSave = (path: string) => {
  const text = readFileSync(path, "utf-8").trim();

  open(text);

  return text;
};

export const write = (session: Session.Session) =>
  encode(Session.toSave(session));

export const seen = ({ run }: Session.Session): Seen => {
  const { round } = run;

  return {
    goal: Run.goalOf(run),
    multiplier: round.multiplier,
    points: round.points,
    price: Round.PhaseSchema.guards.ChoosingFree(round.phase) ? 0 : round.price,
    table: round.table.map((card) => ({
      ephemeral: card.isEphemeral,
      frozen: Card.isFrozen(card, round.turn)
        ? Math.min(
            Option.match(card.maybeFreeze, {
              onNone: () => 0,
              onSome: ({ through }) => through,
            }),
            Round.TURNS
          )
        : 0,
      kind: card.kind,
      locked: card.isLocked,
      up: card.upright,
    })),
    turn: round.turn,
  };
};

/** What is left to spend in the shop, or null out of it. */
export const moneyOf = ({ run }: Session.Session) =>
  Run.StageSchema.guards.Shopping(run.stage)
    ? Run.moneyOf(run, run.stage.shop)
    : null;

export const stageOf = ({ run }: Session.Session) => {
  if (run.stage._tag !== "Playing") {
    return run.stage._tag.toLowerCase();
  }

  return Round.PhaseSchema.guards.ChoosingFree(run.round.phase)
    ? "free"
    : "playing";
};

/** Reads a card back from what its button says aloud. */
export const readLabel = (label: string, language: Language): SeenCard => {
  const { cards, state } = catalogs[language];

  for (const kind of Card.KindSchema.literals) {
    for (const up of [true, false]) {
      if (label.startsWith(state.named(cards.names[kind], up))) {
        return {
          ephemeral: label.includes(cards.ephemeral),
          frozen:
            [1, 2, 3, 4].find((turn) =>
              label.includes(state.frozenThroughTurn(turn))
            ) ?? 0,
          kind,
          locked: label.includes(state.locked),
          up,
        };
      }
    }
  }

  throw new Error(`No card is called like this in ${language}: "${label}"`);
};

/** Accepts the name of a card in the code, in English or in Spanish. */
export const kindOf = (name: string): Card.Kind => {
  const wanted = name.trim().toLowerCase();

  const found = Card.KindSchema.literals.find((kind) =>
    [kind, en.cards.names[kind], es.cards.names[kind]].some(
      (known) => known.toLowerCase() === wanted
    )
  );

  if (found === undefined) {
    throw new Error(
      `No card is called "${name}". Cards: ${Card.KindSchema.literals.map((kind) => en.cards.names[kind]).join(", ")}`
    );
  }

  return found;
};

export const nameOf = (kind: Card.Kind) => en.cards.names[kind];

export const describeCard = (card: SeenCard) =>
  [
    nameOf(card.kind),
    card.up ? "" : "(tapped)",
    card.frozen > 0 ? `(frozen through turn ${card.frozen})` : "",
    card.locked ? "(locked)" : "",
    card.ephemeral ? "(ephemeral)" : "",
  ]
    .filter((part) => part !== "")
    .join(" ");

export const describe = (it: Seen) =>
  `turn ${it.turn}/4 · ${it.points} of ${it.goal} points · price ${it.price === 0 ? "free" : it.price}${it.multiplier > 1 ? ` · ×${it.multiplier}` : ""} · ${it.table.map(describeCard).join(", ")}`;

/** Where the screen and the rules disagree, in words. */
export const differences = (screen: Seen, rules: Seen): readonly string[] => {
  const figures = (["points", "goal", "turn", "price", "multiplier"] as const)
    .filter((name) => screen[name] !== rules[name])
    .map((name) => `${name}: screen ${screen[name]}, rules ${rules[name]}`);

  const shown = screen.table.map(describeCard).join(", ");
  const due = rules.table.map(describeCard).join(", ");

  return shown === due
    ? figures
    : [...figures, `table: screen [${shown}], rules [${due}]`];
};

const DEAL_SECONDS = 2.4;

const DIALOG_SECONDS = 2;

const GLANCE_SECONDS = 0.6;

/** Seconds of animation between two saves, as the game itself times them. */
export const secondsBetween = (
  before: Session.Session,
  after: Session.Session
) => {
  const played = after.game.moves.slice(before.game.moves.length);

  if (
    before.game.seed !== after.game.seed ||
    before.run.number !== after.run.number ||
    after.game.moves.length < before.game.moves.length
  ) {
    return DEAL_SECONDS;
  }

  if (played.length === 0) {
    return after.run.stage._tag === before.run.stage._tag
      ? GLANCE_SECONDS
      : DIALOG_SECONDS;
  }

  const happenings = Option.match(Session.playAll(before, played), {
    onNone: () => [],
    onSome: (step) => step.happenings,
  });

  const beats = Beats.arrange({
    before: before.run.round,
    happenings,
    land: Beats.LAND,
    moves: after.game.moves,
  });

  return (
    Beats.understoodAt(beats) +
    (after.run.stage._tag === "Playing" ? GLANCE_SECONDS : DIALOG_SECONDS)
  );
};

