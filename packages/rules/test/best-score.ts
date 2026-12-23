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
      ...(Round.requiresAim(round) ? [] : [cases.StopStraightening.make({})]),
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

const iceOf = (round: Round.Round, card: Card.Card) =>
  pipe(
    card.maybeFreeze,
    Option.filter(() => Card.isFrozen(card, round.turn)),
    Option.match({
      onNone: () => "",
      // A clone leaves with the turn: how long its ice lasts is all the same.
      onSome: ({ through }) => (card.isClone ? "i" : `i${through}`),
    })
  );

const poseOf = (round: Round.Round, card: Card.Card) =>
  `${card.upright ? "u" : "t"}${card.isLocked ? "l" : ""}${iceOf(round, card)}`;

/** Two cards that look the same are worth the same from here on. */
const lookOf = (round: Round.Round, card: Card.Card) => {
  const isSource = pipe(
    Option.liftPredicate(round.phase, isMidway),
    Option.exists(({ source }) => source === card.id)
  );

  const hasPaid =
    Round.PhaseSchema.guards.Straightening(round.phase) &&
    Array.contains(round.phase.paidWith, card.id);

  return `${card.kind}${poseOf(round, card)}${card.isClone ? "*" : ""}${isSource ? "!" : ""}${hasPaid ? "$" : ""}`;
};

/** Of the ways to pay that lead to equal tables, only one. */
export const distinctMovesFrom = (round: Round.Round): readonly Move.Move[] => {
  const looks = new Map(
    Array.map(round.table, (card) => [card.id, lookOf(round, card)] as const)
  );

  const looksOf = (ids: readonly Card.Id[]) =>
    pipe(
      Array.map(ids, (id) => looks.get(id) ?? ""),
      Array.sortWith((text) => text, Order.String),
      Array.join(" ")
    );

  const distinct = new Map<string, Move.Move>();

  for (const move of movesFrom(round)) {
    const name = Move.MoveSchema.guards.Straighten(move)
      ? `${looksOf([move.target])}<${looksOf(move.payWith)}${Array.contains(move.payWith, move.target)}`
      : JSON.stringify(move);

    distinct.set(name, move);
  }

  return [...distinct.values()];
};

// Like the simulator: two tables with the same cards in another order are one.
const keyOf = (round: Round.Round) => {
  const { phase } = round;

  const cards = pipe(
    round.table,
    Array.map((card) => lookOf(round, card)),
    Array.sortWith((text) => text, Order.String)
  );

  const left = Round.PhaseSchema.guards.Straightening(phase) ? phase.left : "";

  return `${round.price}${round.isDoubling}${round.drawPile.length}${left}${Array.join(cards, " ")}`;
};

const SIZE_STEP = 4 * (Round.CAPACITY + 1);

const PRICE_STEP = SIZE_STEP * (Round.CAPACITY + 1);

/** The upright cards a card can still give way to: Bow straightens another. */
const weightOf = (round: Round.Round, card: Card.Card) => {
  const isStraightening =
    card.kind === "Arch" &&
    Round.PhaseSchema.guards.Aiming(round.phase) &&
    round.phase.source === card.id;

  if (!card.upright) {
    return isStraightening ? 1 : 0;
  }

  return card.kind === "Arch" ? 2 : 1;
};

// Within a turn the price only rises. At the same price the table only grows,
// with clones, and at the same size upright cards only run out. In this order every table is visited once its best score is known.
export const rankOf = (round: Round.Round) => {
  const weight = Array.reduce(
    round.table,
    0,
    (sum, card) => sum + weightOf(round, card)
  );

  const spent = 2 * Round.CAPACITY - weight;

  return (
    round.price * PRICE_STEP +
    round.table.length * SIZE_STEP +
    spent * 2 +
    (isMidway(round.phase) ? 0 : 1)
  );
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
      // Later moves only increase the rank. Large turns need this memory back.
      for (const [rank, tables] of ranks.entries()) {
        yield* tables?.values() ?? [];
        ranks[rank] = undefined;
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
    for (const move of distinctMovesFrom(round)) {
      keep(Result.getOrThrow(Round.play(round, move)).round);
    }
  }

  return top;
};
