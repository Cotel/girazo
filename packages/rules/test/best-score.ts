import { Array, Option, Order, pipe, Result } from "effect";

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
      ...Array.map(
        Array.filter(round.table, (card) => Round.canBeTurned(round, card)),
        ({ id }) => cases.Turn.make({ card: id })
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

export const isMidway = Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"]);

const poseOf = (round: Round.Round, card: Card.Card) => {
  if (card.upright) {
    return Card.isFrozen(card, round.turn) ? "h" : "u";
  }

  if (!Card.isFrozen(card, round.turn)) {
    return "t";
  }

  return card.isClone
    ? "b"
    : Option.match(card.maybeFreeze, {
        onNone: () => "t",
        onSome: ({ through }) => `b${through}`,
      });
};

// Like the simulator: two tables with the same cards in another order are one.
const keyOf = (round: Round.Round) => {
  const { phase } = round;

  const maybeChoice = Option.liftPredicate(phase, isMidway);

  const isSource = (card: Card.Card) =>
    Option.exists(maybeChoice, ({ source }) => source === card.id);

  const cards = pipe(
    round.table,
    Array.map(
      (card) =>
        `${card.kind}${poseOf(round, card)}${card.isClone ? "*" : ""}${isSource(card) ? "!" : ""}`
    ),
    Array.sortWith((text) => text, Order.String)
  );

  const left = Round.PhaseSchema.guards.Straightening(phase) ? phase.left : "";

  return `${round.price}${round.isDoubling}${round.drawPile.length}${left}${Array.join(cards, " ")}`;
};

const PRICE_STEP = 4 * (Round.CAPACITY + 1);

/** The upright cards a card can still give way to: Butterfly leaves a clone. */
const weightOf = (round: Round.Round, card: Card.Card) => {
  const isCloning =
    card.kind === "Butterfly" &&
    Round.PhaseSchema.guards.Aiming(round.phase) &&
    round.phase.source === card.id;

  if (!card.upright) {
    return isCloning ? 1 : 0;
  }

  return card.kind === "Butterfly" ? 2 : 1;
};

// Within a turn the price only rises and, at the same price, upright cards only
// run out. In this order every table is visited once its best score is known.
export const rankOf = (round: Round.Round) => {
  const weight = Array.reduce(
    round.table,
    0,
    (sum, card) => sum + weightOf(round, card)
  );

  const spent = 2 * Round.CAPACITY - weight;

  return round.price * PRICE_STEP + spent * 2 + (isMidway(round.phase) ? 0 : 1);
};

/**
 * Of equal tables it keeps the one with more points, and hands them out by
 * rank, also those added on the way.
 */
export const emptyFrontier = () => {
  const ranks: (Map<string, Round.Round> | undefined)[] = [];

  return {
    keep: (round: Round.Round, rank: number) => {
      const tables = ranks[rank] ?? new Map<string, Round.Round>();
      const key = keyOf(round);
      const known = tables.get(key)?.points ?? Number.NEGATIVE_INFINITY;

      if (known < round.points) {
        tables.set(key, round);
      }

      ranks[rank] = tables;
    },
    *visit() {
      for (const tables of ranks) {
        yield* tables?.values() ?? [];
      }
    },
  };
};

/** Above any rank within a turn. */
const TURN_STEP = 10_000;

const isChoosingFree = Round.PhaseSchema.guards.ChoosingFree;

/**
 * The best score of a deal, knowing the draw order. It tries every legal move
 * and, of two equal tables, follows only the one with more points.
 */
export const bestScore = (order: readonly Card.Kind[]) => {
  const frontier = emptyFrontier();

  let top = Number.NEGATIVE_INFINITY;

  const keep = (round: Round.Round) => {
    if (Round.PhaseSchema.guards.Finished(round.phase)) {
      top = Math.max(top, round.points);

      return;
    }

    const start = round.turn * TURN_STEP;

    frontier.keep(
      round,
      isChoosingFree(round.phase) ? start : start + rankOf(round)
    );
  };

  keep(Round.deal(order));

  for (const round of frontier.visit()) {
    for (const move of movesFrom(round)) {
      keep(Result.getOrThrow(Round.play(round, move)).round);
    }
  }

  return top;
};
