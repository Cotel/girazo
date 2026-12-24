import { Array, Option, pipe, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import {
  distinctMovesFrom,
  isMidway,
  movesFrom,
  rankOf,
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

/** What a move scores, before taking away what it costs. */
export const gainOf = (played: Played) =>
  played.step.round.points - played.before.points + spentIn(played);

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
