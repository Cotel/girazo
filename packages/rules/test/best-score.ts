import { Array, Option, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";

const { cases } = Move.MoveSchema;

export const choose = (
  ids: readonly Card.Id[],
  size: number
): readonly (readonly Card.Id[])[] => {
  if (size === 0) {
    return [[]];
  }

  return Array.flatMap(ids, (id, index) =>
    Array.map(choose(Array.drop(ids, index + 1), size - 1), (rest) => [
      id,
      ...rest,
    ])
  );
};

const paysWithoutCards = (round: Round.Round) =>
  Option.exists(Round.payment(round), (payment) =>
    Array.contains(["Drawing", "Points"], payment)
  );

const paymentsFor = (round: Round.Round, target: Card.Id) =>
  paysWithoutCards(round)
    ? [[]]
    : choose(Round.payers(round, target), round.price);

export const movesFrom = (round: Round.Round): readonly Move.Move[] =>
  Round.PhaseSchema.match(round.phase, {
    Aiming: () => [
      cases.StopStraightening.make({}),
      ...Array.map(Round.targets(round), (target) =>
        cases.Aim.make({ target })
      ),
    ],
    ChoosingFree: () =>
      Array.map(Round.targets(round), (target) =>
        cases.StraightenFree.make({ target })
      ),
    Finished: () => [],
    Playing: () => [
      cases.EndTurn.make({}),
      ...Array.map(Array.filter(round.table, Round.canBeTurned), ({ id }) =>
        cases.Turn.make({ card: id })
      ),
      ...Array.map(
        Array.filter(round.table, (card) => Round.canDrawWith(round, card)),
        ({ id }) => cases.DrawCard.make({ card: id })
      ),
      ...Array.map(
        Array.filter(round.table, (card) =>
          Round.canStraightenItself(round, card)
        ),
        ({ id }) => cases.StraightenItself.make({ card: id })
      ),
    ],
    Straightening: () => [
      cases.StopStraightening.make({}),
      ...Array.flatMap(Round.targets(round), (target) =>
        Array.map(paymentsFor(round, target), (payWith) =>
          cases.Straighten.make({ payWith, target })
        )
      ),
    ],
  });

const keyOf = (round: Round.Round) => {
  const cards = Array.map(
    round.table,
    (card) =>
      `${card.upright ? "u" : "t"}${Option.match(card.maybeFreeze, { onNone: () => 0, onSome: ({ through }) => through })}`
  );

  const phase = Round.PhaseSchema.match(round.phase, {
    Aiming: ({ source }) => `a${source}`,
    ChoosingFree: () => "c",
    Finished: () => "f",
    Playing: () => "p",
    Straightening: ({ left, source }) => `s${left}${source}`,
  });

  return `${round.turn}${round.price}${phase}${Array.join(cards, "")}`;
};

// Within a turn the price only rises and, at the same price, cards only get
// turned: in this order every table is visited once its best score is known.
const rankOf = (round: Round.Round) => {
  const start = round.turn * 1000;

  if (Round.PhaseSchema.guards.ChoosingFree(round.phase)) {
    return start;
  }

  const isPlaying = Round.PhaseSchema.guards.Playing(round.phase);

  return (
    start +
    round.price * 20 +
    Card.countTurned(round.table) * 2 +
    (isPlaying ? 1 : 0)
  );
};

const lastRank = (Round.TURNS + 1) * 1000;

/**
 * The best score of a deal, knowing the draw order. It tries every legal move
 * and, of two equal tables, follows only the one with more points.
 */
export const bestScore = (order: readonly Card.Kind[]) => {
  const ranks = Array.makeBy(lastRank, () => new Map<string, Round.Round>());

  let top = Number.NEGATIVE_INFINITY;

  const keep = (round: Round.Round) => {
    if (Round.PhaseSchema.guards.Finished(round.phase)) {
      top = Math.max(top, round.points);

      return;
    }

    const rank = ranks[rankOf(round)];

    const key = keyOf(round);

    if ((rank?.get(key)?.points ?? Number.NEGATIVE_INFINITY) < round.points) {
      rank?.set(key, round);
    }
  };

  keep(Round.deal(order));

  for (const rank of ranks) {
    for (const round of rank.values()) {
      for (const move of movesFrom(round)) {
        keep(Result.getOrThrow(Round.play(round, move)).round);
      }
    }
  }

  return top;
};
