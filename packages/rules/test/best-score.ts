import { Array, Option, Order, pipe, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import { rankQueue } from "./rank-queue.ts";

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

const paymentsFor = (round: Round.Round, target: Card.Id) =>
  pipe(
    Round.payment(round),
    Option.filter((payment) => !Array.contains(["Drawing", "Points"], payment)),
    Option.match({
      onNone: () => [[]],
      onSome: (payment) =>
        choose(Round.payers(round, target), Round.costNow(round, payment)),
    })
  );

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
      // An ephemeral card leaves with the turn: how long its ice lasts is all the same.
      onSome: ({ through }) => (card.isEphemeral ? "i" : `i${through}`),
    })
  );

const poseOf = (round: Round.Round, card: Card.Card) =>
  `${card.upright ? "u" : "t"}${card.isLocked ? "l" : ""}${iceOf(round, card)}`;

/**
 * The cards of the turn, while a Lightning is there to count them or may still
 * come. Otherwise nothing depends on which ones were tilted.
 */
export const remembered = ({
  drawPile,
  edition,
  table,
  turnedCards,
}: Round.Round): readonly Card.Id[] =>
  !Round.hasLocks({ edition }) &&
  (Array.contains(drawPile, "Lightning") ||
    Array.some(table, ({ kind }) => kind === "Lightning"))
    ? turnedCards
    : [];

/** Of those cards, how many have left the table. */
export const rememberedGone = (round: Round.Round) =>
  Array.filter(remembered(round), (id) =>
    Option.isNone(Round.findCard(round, id))
  ).length;

const isFreezing = Round.Happened.$is("Frozen");

/**
 * What a card has gone through in an activation that has not scored yet. Ice
 * on a card that was already frozen is worth nothing.
 */
const pendingOf = ({ maybeActivation, turn }: Round.Round, { id }: Card.Card) =>
  Option.match(maybeActivation, {
    onNone: () => "",
    onSome: ({ happenings, table }) =>
      pipe(
        happenings,
        Array.filter(
          (happening) =>
            happening.card === id &&
            !(
              isFreezing(happening) &&
              Array.some(
                table,
                (card) => card.id === id && Card.isFrozen(card, turn)
              )
            )
        ),
        Array.map(({ _tag }) => `~${_tag}`),
        Array.join("")
      ),
  });

/** Two cards that look the same are worth the same from here on. */
const lookOf = (round: Round.Round, card: Card.Card) => {
  const isSource = pipe(
    Option.liftPredicate(round.phase, isMidway),
    Option.exists(({ source }) => source === card.id)
  );

  const hasPaid =
    Round.PhaseSchema.guards.Straightening(round.phase) &&
    Array.contains(round.phase.paidWith, card.id);

  const isCounted = Array.contains(remembered(round), card.id);

  return `${card.kind}${poseOf(round, card)}${card.isEphemeral ? "*" : ""}${isSource ? "!" : ""}${hasPaid ? "$" : ""}${isCounted ? "^" : ""}${pendingOf(round, card)}`;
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

  return `${round.price}×${round.multiplier}:${round.drawPile.length}${left}^${rememberedGone(round)}${Array.join(cards, " ")}`;
};

const upTo = (limit: number) => limit + 1;

/** Upright cards, with the one whose effect is not over yet. */
export const standing = ({ phase, table }: Round.Round) =>
  Array.filter(
    table,
    ({ id, upright }) => upright || (isMidway(phase) && phase.source === id)
  );

const YOYO_STEP = 2;

const BOW_STEP = YOYO_STEP * upTo(Round.CAPACITY);

const SIZE_STEP = BOW_STEP * upTo(Round.CAPACITY);

const WEIGHT_STEP = SIZE_STEP * upTo(Round.CAPACITY);

const HEAVIEST = 3;

const LEVEL_STEP = WEIGHT_STEP * upTo(HEAVIEST * Round.CAPACITY);

/** More cards than any deck has left. */
const LARGEST_PILE = 20;

/**
 * An upright card weighs more than the upright cards it can give way to. Yoyo
 * weighs nothing: any number of them may stand up behind another card.
 */
const weightOf = ({ kind }: Card.Card) => {
  if (kind === "Yoyo") {
    return 0;
  }

  if (kind === "Arch" || kind === "Butterfly") {
    return HEAVIEST;
  }

  return kind === "Spark" ? 2 : 1;
};

/**
 * Every move of a turn increases it, so each table is visited once its best
 * score is known. The price only rises and the deck only shrinks. Otherwise the
 * upright cards weigh less and less, except when Bow straightens Butterfly or
 * Butterfly clones Bow, which adds a card. Choosing, the source counts as
 * upright until its effect is over.
 *
 * Upright Yoyos come last. They only stand up behind a card that was
 * straightened, which already raised the rank by more: paying raises the price,
 * and Bow leaves less weight or fewer Bows. Until the next one, they only tilt.
 */
export const rankOf = (round: Round.Round) => {
  const { drawPile, phase, price, table } = round;

  const pending = standing(round);
  const weight = Array.reduce(pending, 0, (sum, card) => sum + weightOf(card));
  const bows = Array.filter(pending, ({ kind }) => kind === "Arch").length;
  const yoyos = Array.filter(pending, ({ kind }) => kind === "Yoyo").length;

  return (
    (price + LARGEST_PILE - drawPile.length) * LEVEL_STEP +
    (HEAVIEST * Round.CAPACITY - weight) * WEIGHT_STEP +
    table.length * SIZE_STEP +
    (Round.CAPACITY - bows) * BOW_STEP +
    (Round.CAPACITY - yoyos) * YOYO_STEP +
    (isMidway(phase) ? 1 : 0)
  );
};

/** Of equal tables it keeps the one with more points. */
export const keepBest = (
  tables: Map<string, Round.Round>,
  round: Round.Round
) => {
  const key = keyOf(round);
  const known = tables.get(key)?.points ?? Number.NEGATIVE_INFINITY;

  if (known < round.points) {
    tables.set(key, round);
  }
};

/** Hands out the best tables by rank, also those added on the way. */
export const emptyFrontier = () => {
  const queue = rankQueue<Map<string, Round.Round>>();

  return {
    keep: (round: Round.Round, rank: number) => {
      keepBest(
        queue.layerAt(rank, () => new Map()),
        round
      );
    },
    *visit() {
      for (const tables of queue.visit()) {
        yield* tables.values();
      }
    },
  };
};

/** Above any rank within a turn. */
const TURN_STEP = 60 * LEVEL_STEP;

const isChoosingFree = Round.PhaseSchema.guards.ChoosingFree;

/**
 * The best score of a deal, knowing the draw order. It tries every legal move
 * and, of two equal tables, follows only the one with more points.
 */
export const bestScore = (
  order: readonly Card.Kind[],
  edition: Round.Edition
) => {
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

  keep(Round.deal(order, edition));

  for (const round of frontier.visit()) {
    for (const move of distinctMovesFrom(round)) {
      keep(Result.getOrThrow(Round.play(round, move)).round);
    }
  }

  return top;
};
