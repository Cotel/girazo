import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option, pipe } from "effect";

import type { Catalog } from "./language/en.ts";
import * as Selection from "./selection.ts";
import * as Session from "./session.ts";

/**
 * This seed deals Star, Flower and Star; then Flame, Eye and Eye arrive. The
 * steps rely on that deal: `tutorial.test.ts` checks it.
 */
const SEED = 3238;

/** The most the first three cards can give, with the Flower last. */
const BEST_OPENING = 11;

export interface Lesson {
  /** Already tilted the first three: can compare with another order. */
  readonly hasTriedOrder: boolean;
  /** The game that waits for the tutorial to end. */
  readonly maybePaused: Option.Option<Session.Session>;
}

/** The part of the screen being talked about. */
export type Spot = "EndTurn" | "Goal" | "Price" | "Undo";

export interface Advice {
  readonly lines: readonly string[];
  readonly maybeCard: Option.Option<Card.Kind>;
  readonly maybeSpot: Option.Option<Spot>;
}

export interface Scene {
  readonly attention: Selection.Attention;
  readonly canHover: boolean;
  readonly lesson: Lesson;
  readonly session: Session.Session;
  readonly words: Catalog;
}

interface Facts {
  readonly canHover: boolean;
  readonly goal: number;
  readonly hasTriedOrder: boolean;
  readonly isStanding: (kind: Card.Kind) => boolean;
  /** What was played this turn, not counting the free card. */
  readonly moves: readonly Move.Move[];
  readonly round: Round.Round;
  readonly words: Catalog["tutorial"];
}

interface Step {
  readonly isDue: (facts: Facts) => boolean;
  readonly say: (facts: Facts) => Advice;
}

const advice = (
  lines: readonly string[],
  about: { readonly card?: Card.Kind; readonly spot?: Spot } = {}
): Advice => ({
  lines,
  maybeCard: Option.fromUndefinedOr(about.card),
  maybeSpot: Option.fromUndefinedOr(about.spot),
});

const turned = ({ round }: Facts) => Card.countTurned(round.table);

const isAllTurned = (round: Round.Round) =>
  Card.countTurned(round.table) === round.table.length;

const isPlaying = ({ round }: Facts, turn: number) =>
  round.turn === turn && Round.PhaseSchema.guards.Playing(round.phase);

const hasJustStraightened = ({ moves }: Facts) =>
  Option.exists(
    Array.last(moves),
    Move.MoveSchema.isAnyOf(["StopStraightening", "Straighten"])
  );

/**
 * What is said at each moment: the first step whose turn it is speaks. None
 * forces anything, and if no step applies the table speaks, as always.
 */
const steps: readonly Step[] = [
  {
    isDue: (facts) =>
      isPlaying(facts, 1) && !facts.hasTriedOrder && turned(facts) === 0,
    say: ({ goal, words }) => advice(words.goal(goal), { spot: "Goal" }),
  },
  {
    isDue: (facts) => isPlaying(facts, 1) && !facts.hasTriedOrder,
    say: ({ words }) => advice(words.firstCard),
  },
  {
    isDue: (facts) => isPlaying(facts, 1) && !isAllTurned(facts.round),
    say: ({ words }) => advice(words.order),
  },
  {
    isDue: (facts) => isPlaying(facts, 1) && facts.round.points < BEST_OPENING,
    say: ({ round, words }) =>
      advice(words.betterOrder(round.points, BEST_OPENING), { spot: "Undo" }),
  },
  {
    isDue: (facts) => isPlaying(facts, 1),
    say: ({ round, words }) =>
      advice(words.best(round.points), { card: "Flower", spot: "EndTurn" }),
  },
  {
    isDue: ({ round }) =>
      round.turn === 2 && Round.PhaseSchema.guards.ChoosingFree(round.phase),
    say: ({ words }) => advice(words.flameArrives, { card: "RedArrows" }),
  },
  {
    isDue: (facts) => isPlaying(facts, 2) && facts.isStanding("RedArrows"),
    say: ({ canHover, words }) =>
      advice(words.readFlame(canHover), { card: "RedArrows" }),
  },
  {
    isDue: (facts) => isPlaying(facts, 2) && hasJustStraightened(facts),
    say: ({ round, words }) =>
      advice(
        round.price === 1 ? words.priceStays : words.priceRose(round.price),
        { spot: "Price" }
      ),
  },
  {
    isDue: (facts) =>
      isPlaying(facts, 3) && Array.isReadonlyArrayEmpty(facts.moves),
    say: ({ words }) =>
      advice(words.priceResets, {
        spot: "Price",
      }),
  },
  {
    isDue: (facts) => isPlaying(facts, 3) && facts.isStanding("Eye"),
    say: ({ words }) =>
      advice(words.eye, {
        card: "Eye",
      }),
  },
  {
    isDue: (facts) =>
      isPlaying(facts, Round.TURNS) && Array.isReadonlyArrayEmpty(facts.moves),
    say: ({ goal, round, words }) =>
      advice(
        words.lastTurn({ goal, short: Math.max(0, goal - round.points) }),
        { spot: "Goal" }
      ),
  },
];

const movesThisTurn = ({ game: { moves } }: Session.Session) => {
  const turnStart = Option.match(
    Array.findLastIndex(moves, Move.MoveSchema.guards.EndTurn),
    { onNone: () => 0, onSome: (index) => index + 1 }
  );

  return Array.filter(
    Array.drop(moves, turnStart),
    (move) => !Move.MoveSchema.guards.StraightenFree(move)
  );
};

const factsOf = ({ canHover, lesson, session, words }: Scene): Facts => {
  const { round } = session.run;

  return {
    canHover,
    goal: Run.goalOf(session.run),
    hasTriedOrder: lesson.hasTriedOrder,
    isStanding: (kind) =>
      Array.some(round.table, (card) => card.kind === kind && card.upright),
    moves: movesThisTurn(session),
    round,
    words: words.tutorial,
  };
};

/** Round passed and card chosen: there is nothing left to teach. */
export const isLearned = ({ run }: Session.Session) => run.number > 1;

/** While choosing cards for an activation, the table already guides. */
export const advise = (scene: Scene): Option.Option<Advice> => {
  if (
    Selection.isAttending.Choosing(scene.attention) ||
    isLearned(scene.session)
  ) {
    return Option.none();
  }

  const facts = factsOf(scene);

  return pipe(
    Array.findFirst(steps, ({ isDue }) => isDue(facts)),
    Option.map(({ say }) => say(facts))
  );
};

export const begin = (maybePaused: Lesson["maybePaused"]): Lesson => ({
  hasTriedOrder: false,
  maybePaused,
});

/** Its lessons are about Flower, which games no longer start with. */
export const deal = Session.resume(
  Option.some({
    game: Game.start(SEED, Card.starterDeckWithFlower.length),
  })
);

export const follow = (lesson: Lesson, { run }: Session.Session): Lesson => ({
  ...lesson,
  hasTriedOrder:
    lesson.hasTriedOrder || (run.round.turn === 1 && isAllTurned(run.round)),
});
