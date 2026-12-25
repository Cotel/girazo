import { Array, Option, pipe, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import {
  distinctMovesFrom,
  isMidway,
  movesFrom,
  rankOf,
  standing,
} from "./best-score.ts";

/** From this price on, no table has enough cards to pay with them. */
export const POINTS_ONLY = Round.CAPACITY + 2;

export interface Played {
  readonly before: Round.Round;
  readonly move: Move.Move;
  readonly step: Round.Step;
}

const { EndTurn: endsTurn } = Move.MoveSchema.guards;

const isSpent = Round.Happened.$is("Spent");

const spentIn = ({ step }: Played) =>
  Array.reduce(step.happenings, 0, (sum, happening) =>
    isSpent(happening) ? sum + happening.points : sum
  );

/** The kind of the card a move tilts to use it. Wind uses only itself. */
const usedKind = ({ before, move }: Played) =>
  pipe(
    Option.liftPredicate(move, Move.MoveSchema.guards.Turn),
    Option.flatMap(({ card }) => Round.findCard(before, card)),
    Option.map(({ kind }) => kind)
  );

const uses = (played: Played, kinds: readonly Card.Kind[]) =>
  Option.exists(usedKind(played), (kind) => Array.contains(kinds, kind));

/**
 * What Lightning may add for the cards of the turn, one point each. It is the
 * only score that grows with something other than the table.
 */
const countedByLightning = (played: Played) =>
  uses(played, ["Lightning"])
    ? played.before.multiplier * played.before.turnedCards.length
    : 0;

/**
 * What a move scores, before taking away what it costs and without what
 * Lightning counts.
 */
export const gainOf = (played: Played) =>
  played.step.round.points -
  played.before.points +
  spentIn(played) -
  countedByLightning(played);

/** Yoyos stand up for free: they are left out, as `rankOf` weighs them. */
const roomOf = (round: Round.Round) =>
  Array.filter(standing(round), ({ kind }) => kind !== "Yoyo").length +
  Round.freeSpaces(round) +
  round.drawPile.length;

/**
 * What using a Lightning or a Cherry and creating a card take up. Both live off
 * the same payments, so a turn cannot have much of the two.
 */
const takenUpBy = (played: Played) =>
  (uses(played, ["Cherry", "Lightning"]) ? 1 : 0) +
  played.step.round.arrivals -
  played.before.arrivals;

const inTurn = Round.PhaseSchema.isAnyOf([
  "Aiming",
  "Playing",
  "Straightening",
]);

/**
 * Why every turn ends. `rankOf` has a top at each price, so only so many moves
 * fit between two payments, and each scores up to a fixed amount. From
 * `POINTS_ONLY` on, each payment takes the price in points, and the price keeps
 * rising: sooner or later it takes more than was scored since the last one.
 *
 * Only Lightning has no fixed amount: it scores one more for each card already
 * tilted this turn, and those are never more than the cards there have been.
 * Say that n payments are made and d cards are created from `POINTS_ONLY` on.
 * `roomOf` has a top and a bottom, so by the rule about it Lightning and Cherry
 * are used n − d times at most, give or take a constant. A Lightning scores d
 * at most, give or take another, before Cherry; and with Cherry, `SHARE` times
 * as much for each card used. So all of it is at most SHARE × (n − d) × d, whose
 * top is SHARE × n² / 4. The payments take n² / 2. While SHARE stays under 2,
 * they win in the end.
 */
const rules = [
  {
    holds: ({ before, step }: Played) =>
      step.round.price === before.price ||
      step.round.price === before.price + 1,
    name: "the price stays or rises by one",
  },
  {
    holds: ({ before, step }: Played) => rankOf(step.round) > rankOf(before),
    name: "the rank rises",
  },
  {
    holds: (played: Played) =>
      played.step.round.price === played.before.price ||
      played.before.price < POINTS_ONLY ||
      spentIn(played) === played.before.price,
    name: `from price ${POINTS_ONLY} on, paying takes the price in points`,
  },
  {
    holds: ({ step: { round } }: Played) =>
      Array.dedupe(round.turnedCards).length === round.turnedCards.length &&
      Array.every(round.turnedCards, (id) => id < round.arrivals),
    name: "the cards of the turn are there once each, and have been on the table",
  },
  {
    holds: (played: Played) =>
      played.before.price < POINTS_ONLY ||
      takenUpBy(played) + roomOf(played.step.round) - roomOf(played.before) <=
        played.step.round.price - played.before.price,
    name: `from price ${POINTS_ONLY} on, using Lightning or Cherry and creating a card take a payment each`,
  },
  {
    holds: (played: Played) =>
      played.step.round.multiplier <=
      played.before.multiplier * (uses(played, ["Cherry"]) ? 2 : 1),
    name: "only a Cherry doubles, and once",
  },
  {
    holds: (played: Played) =>
      !uses(played, ["Lightning"]) || played.step.round.multiplier === 1,
    name: "Lightning spends what Cherry left waiting",
  },
  {
    holds: ({ step }: Played) => step.round.points >= 0,
    name: "points never go below zero",
  },
  {
    holds: ({ step }: Played) => step.round.table.length <= Round.CAPACITY,
    name: "the table has room for its cards",
  },
  {
    holds: ({ step }: Played) => inTurn(step.round.phase),
    name: "the move stays in the turn",
  },
];

export const brokenRules = (played: Played) =>
  pipe(
    rules,
    Array.filter(({ holds }) => !holds(played)),
    Array.map(({ name }) => name)
  );

const poseOf = (card: Card.Card) =>
  pipe(
    [
      card.upright ? "upright" : "tilted",
      ...(card.isLocked ? ["locked"] : []),
      ...(Option.isSome(card.maybeFreeze) ? ["frozen"] : []),
      ...(card.isEphemeral ? ["ephemeral"] : []),
    ],
    Array.join(" ")
  );

const describeRound = ({ multiplier, points, price, table }: Round.Round) =>
  `price ${price}, x${multiplier}, ${points} points: ${pipe(
    Array.map(table, (card) => `${card.kind} (${poseOf(card)})`),
    Array.join(", ")
  )}`;

/**
 * How much each card used multiplies a Lightning, at most: reaching ×4 takes
 * two Cherries and the Lightning itself.
 */
export const shareOf = (multipliers: readonly number[]) =>
  Math.max(
    ...Array.map(
      multipliers,
      (multiplier) => multiplier / (Math.log2(multiplier) + 1)
    )
  );

export const describePlayed = ({ before, move, step }: Played) =>
  `${describeRound(before)}\n  ${JSON.stringify(move)}\n  ${describeRound(step.round)}`;

/**
 * Plays every move of a table and goes on until its effect is over.
 *
 * @yields {Played} each move, those that choose cards included.
 */
export const movesOf = function* movesOf(
  before: Round.Round,
  isWanted: (move: Move.Move) => boolean = () => true
): Generator<Played> {
  // Only paying offers moves that lead to equal tables.
  const moves = isMidway(before.phase)
    ? distinctMovesFrom(before)
    : movesFrom(before);

  for (const move of moves) {
    if (!endsTurn(move) && (isMidway(before.phase) || isWanted(move))) {
      const step = Result.getOrThrow(Round.play(before, move));

      yield { before, move, step };

      if (isMidway(step.round.phase)) {
        yield* movesOf(step.round);
      }
    }
  }
};

export type Look = Omit<Card.Card, "id">;

export const lay = (
  looks: readonly Look[],
  changes: Partial<Round.Round> = {}
): Round.Round => ({
  ...Round.deal([]),
  arrivals: looks.length,
  table: Array.map(looks, (look, id) => ({
    ...look,
    id: Card.IdSchema.make(id),
  })),
  ...changes,
});

const actorsOf = ({ before, move }: Played): readonly Card.Id[] => [
  ...("card" in move ? [move.card] : []),
  ...("target" in move ? [move.target] : []),
  ...(isMidway(before.phase) ? [before.phase.source] : []),
  // They still have to score.
  ...Option.match(before.maybeActivation, {
    onNone: () => [],
    onSome: ({ happenings }) => Array.map(happenings, ({ card }) => card),
  }),
];

const isPassive = ({ kind }: Card.Card) =>
  kind === "Yoyo" || Card.isWatcher(kind);

/**
 * The same move, with a Star in place of every card that takes no part. Those
 * that act on what happens to others always take part.
 */
export const isSameAmongStars = (played: Played) => {
  const { before, move, step } = played;
  const actors = actorsOf(played);

  const among: Round.Round = {
    ...before,
    table: Array.map(before.table, (card) =>
      Array.contains(actors, card.id) || isPassive(card)
        ? card
        : { ...card, kind: "Star" }
    ),
  };

  return Result.match(Round.play(among, move), {
    onFailure: () => false,
    onSuccess: (other) =>
      other.round.price === step.round.price &&
      other.round.multiplier === step.round.multiplier &&
      other.round.points === step.round.points,
  });
};
