import { Array, Data, Option, Order, pipe, Result, Schema } from "effect";

import * as Card from "./card.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";

/**
 * Activating a card that straightens means choosing everything first: how many,
 * which ones and what pays for them. The usual moves come out of here; there
 * are no new rules.
 */
export const PlanSchema = Schema.Struct({
  amount: Schema.Int,
  payWith: Schema.Array(Card.IdSchema),
  source: Card.IdSchema,
  targets: Schema.Array(Card.IdSchema),
});

export type Plan = typeof PlanSchema.Type;

/** How many are straightened, and what that costs in all. */
export interface Bill {
  readonly amount: number;
  readonly total: number;
}

/** Why an option cannot be paid for. */
export type Obstacle = Data.TaggedEnum<{
  FewInPile: { readonly found: number; readonly needed: number };
  FewPoints: { readonly points: number; readonly total: number };
  /** The card straightened stays, so it is needed besides the ones removed. */
  FewRemovable: Bill & { readonly missing: number };
  FewSpaces: { readonly found: number; readonly needed: number };
  FewTargets: { readonly found: number };
  FewToFreeze: { readonly missing: number; readonly total: number };
  NeverFits: { readonly total: number };
}>;

export const Obstructed = Data.taggedEnum<Obstacle>();

/** What a card does to the ones you choose. */
export type Means = Card.Aim | Card.Payment;

/** One of the activations a card offers, with its full cost. */
export interface Choice {
  readonly amount: number;
  readonly maybeObstacle: Option.Option<Obstacle>;
  readonly means: Means;
  /** What the card scores for it, besides what the straightened one scores. */
  readonly prize: number;
  readonly total: number;
}

const { cases } = Move.MoveSchema;

/** Straightening several in a row: the price goes up with each one. */
export const totalFor = (
  payment: Card.Payment,
  { amount, price }: { readonly amount: number; readonly price: number }
) =>
  Array.reduce(
    // `makeBy` never makes fewer than one.
    Array.take(
      Array.makeBy(amount, (index) => Round.costAt(payment, price + index)),
      amount
    ),
    0,
    (total, cost) => total + cost
  );

export const start = (source: Card.Id, amount: number): Plan => ({
  amount,
  payWith: [],
  source,
  targets: [],
});

export const paymentOf = (round: Round.Round, source: Card.Id) =>
  pipe(
    Round.findCard(round, source),
    Option.flatMap(({ kind }) => Card.straightener(kind)),
    Option.map(({ payment }) => payment)
  );

const aimOf = (round: Round.Round, source: Card.Id) =>
  Option.flatMap(Round.findCard(round, source), ({ kind }) => Card.aim(kind));

export const meansOf = (
  round: Round.Round,
  source: Card.Id
): Option.Option<Means> =>
  Option.orElse(paymentOf(round, source), () => aimOf(round, source));

/** The table with the card already tilted, which is how you choose and pay. */
const tableAfterTurning = (round: Round.Round, source: Card.Id) =>
  Array.map(round.table, (card) =>
    card.id === source ? { ...card, upright: false } : card
  );

const idsOf = (cards: readonly Card.Card[]) => Array.map(cards, ({ id }) => id);

export const targets = (
  round: Round.Round,
  source: Card.Id
): readonly Card.Id[] =>
  Option.isSome(aimOf(round, source))
    ? Round.aimTargets(round, source)
    : idsOf(
        Array.filter(
          round.table,
          (card) => card.id !== source && Round.canBeStraightened(round, card)
        )
      );

/** What the points in hand leave to pay for, if points are what pays. */
const missingPoints = (
  round: Round.Round,
  { amount, source }: Pick<Plan, "amount" | "source">
) => {
  const { points, price } = round;

  return Option.contains(paymentOf(round, source), "Points")
    ? Math.max(0, totalFor("Points", { amount, price }) - points)
    : 0;
};

/** Spring and Top score when straightened, and that can pay for the next one. */
const funders = (
  round: Round.Round,
  plan: Pick<Plan, "amount" | "source">
): readonly Card.Id[] => {
  const turned = { ...round, table: tableAfterTurning(round, plan.source) };
  const missing = missingPoints(round, plan);

  return plan.amount === 2 && round.points >= round.price
    ? Array.filter(targets(round, plan.source), (id) =>
        Option.exists(
          Round.findCard(turned, id),
          (card) => Round.returnPoints(turned, card) >= missing
        )
      )
    : [];
};

/** Flame can pay for its second target with what the first one scores. */
export const requiresFunder = (round: Round.Round, plan: Plan) =>
  plan.amount === 2 && missingPoints(round, plan) > 0;

const hasFunder = (
  round: Round.Round,
  plan: Plan,
  chosen: readonly Card.Id[]
) =>
  Array.isReadonlyArrayNonEmpty(
    Array.intersection(chosen, funders(round, plan))
  );

/** With both chosen the next pick replaces the first, so only the last stays. */
export const targetOptions = (round: Round.Round, plan: Plan) => {
  const last = Array.takeRight(plan.targets, 1);

  return requiresFunder(round, plan) &&
    Array.isReadonlyArrayNonEmpty(last) &&
    !hasFunder(round, plan, last)
    ? funders(round, plan)
    : targets(round, plan.source);
};

/** Cards that can pay once these targets are chosen. */
export const payers = (
  round: Round.Round,
  { source, targets: chosen }: Pick<Plan, "source" | "targets">
): readonly Card.Id[] =>
  Option.match(paymentOf(round, source), {
    onNone: () => [],
    onSome: (payment) =>
      idsOf(
        Array.filter(
          tableAfterTurning(round, source),
          (card) =>
            (!Array.contains(chosen, card.id) ||
              Round.paysForItself(payment)) &&
            Round.canPay[payment](round, card)
        )
      ),
  });

/** How many cards have to be chosen to pay. */
export const cardsToPay = (round: Round.Round, { amount, source }: Plan) =>
  pipe(
    paymentOf(round, source),
    Option.filter((payment) => payment !== "Points"),
    Option.match({
      onNone: () => 0,
      onSome: (payment) => totalFor(payment, { amount, price: round.price }),
    })
  );

export const isComplete = (round: Round.Round, plan: Plan) =>
  plan.targets.length === plan.amount &&
  plan.payWith.length === cardsToPay(round, plan) &&
  (plan.amount !== 0 ||
    !Option.contains(aimOf(round, plan.source), "Turning") ||
    Array.isReadonlyArrayEmpty(targets(round, plan.source))) &&
  (!requiresFunder(round, plan) || hasFunder(round, plan, plan.targets));

type FindObstacle = (
  round: Round.Round,
  source: Card.Id,
  bill: Bill
) => Option.Option<Obstacle>;

const fewPoints = (
  { points }: Round.Round,
  total: number
): Option.Option<Obstacle> =>
  points < total
    ? Option.some(Obstructed.FewPoints({ points, total }))
    : Option.none();

const emptyPile = ({ drawPile }: Round.Round): Option.Option<Obstacle> =>
  Array.isReadonlyArrayEmpty(drawPile)
    ? Option.some(Obstructed.FewInPile({ found: 0, needed: 1 }))
    : Option.none();

const fullTable = (round: Round.Round): Option.Option<Obstacle> =>
  Round.freeSpaces(round) === 0
    ? Option.some(Obstructed.FewSpaces({ found: 0, needed: 1 }))
    : Option.none();

const missingCards = (
  round: Round.Round,
  source: Card.Id,
  needed: number
): Option.Option<number> => {
  const found = payers(round, { source, targets: [] }).length;

  return found < needed ? Option.some(needed - found) : Option.none();
};

const paymentObstacle: Record<Means, FindObstacle> = {
  Freezing: (round, source, { total }) =>
    Option.map(missingCards(round, source, total), (missing) =>
      Obstructed.FewToFreeze({ missing, total })
    ),
  Cloning: () => Option.none(),
  Locking: () => Option.none(),
  Points: (round, source, { amount, total }) =>
    Array.isReadonlyArrayEmpty(funders(round, { amount, source }))
      ? fewPoints(round, total)
      : Option.none(),
  Removing: (round, source, { amount, total }) =>
    Option.map(missingCards(round, source, total + amount), (missing) =>
      Obstructed.FewRemovable({ amount, missing, total })
    ),
  Straightening: () => Option.none(),
  Sweeping: () => Option.none(),
  Turning: () => Option.none(),
};

type Unchecked = Omit<Choice, "maybeObstacle">;

const obstacle = (
  round: Round.Round,
  source: Card.Id,
  { amount, means, total }: Unchecked
): Option.Option<Obstacle> => {
  if (means === "Freezing" && total > Round.CAPACITY) {
    return Option.some(Obstructed.NeverFits({ total }));
  }

  if (means === "Cloning" && Round.freeSpaces(round) === 0) {
    return fullTable(round);
  }

  const found = targets(round, source).length;

  return found < amount
    ? Option.some(Obstructed.FewTargets({ found }))
    : paymentObstacle[means](round, source, { amount, total });
};

interface Ability {
  readonly means: Means;
  readonly reach: number;
}

const abilityOf = (kind: Card.Kind): Option.Option<Ability> =>
  pipe(
    Card.straightener(kind),
    Option.map(({ payment, reach }): Ability => ({ means: payment, reach })),
    Option.orElse(() =>
      Option.map(Card.aim(kind), (means) => ({ means, reach: 1 }))
    )
  );

const choicesAt = (
  kind: Card.Kind,
  price: number,
  findObstacle: (choice: Unchecked) => Option.Option<Obstacle>
): readonly Choice[] =>
  Option.match(abilityOf(kind), {
    onNone: () => [],
    onSome: ({ means, reach }) =>
      Array.makeBy(reach, (index) => {
        const amount = index + 1;

        const total = Option.match(Card.straightener(kind), {
          onNone: () => 0,
          onSome: ({ payment }) => totalFor(payment, { amount, price }),
        });

        const prize = Round.prizeAt(kind, price);
        const choice = { amount, means, prize, total };

        return { ...choice, maybeObstacle: findObstacle(choice) };
      }),
  });

/**
 * The activations of a card at the current price. With no target,
 * Spider and Wind just score.
 */
export const choices = (
  round: Round.Round,
  { id, kind }: Card.Card
): readonly Choice[] =>
  (kind === "Spider" || kind === "Wind") &&
  Array.isReadonlyArrayEmpty(targets(round, id))
    ? []
    : choicesAt(kind, round.price, (choice) => obstacle(round, id, choice));

const soloObstacles: Partial<
  Record<Card.Kind, (round: Round.Round) => Option.Option<Obstacle>>
> = {
  Bubble: emptyPile,
  Cloud: (round) =>
    pipe(
      fewPoints(round, round.price),
      Option.orElse(() => emptyPile(round)),
      Option.orElse(() => fullTable(round))
    ),
  Spark: fullTable,
  Wave: (round) => fewPoints(round, round.price),
};

const soloObstacle = (round: Round.Round, kind: Card.Kind) =>
  soloObstacles[kind]?.(round) ?? Option.none<Obstacle>();

/** The figures written on a card. */
export interface Terms {
  readonly choices: readonly Choice[];
  /** What stops the effect of a card that does not choose others. */
  readonly maybeObstacle: Option.Option<Obstacle>;
  readonly price: number;
}

export const terms = (round: Round.Round, card: Card.Card): Terms => ({
  choices: choices(round, card),
  maybeObstacle: soloObstacle(round, card.kind),
  price: round.price,
});

/** Off the table: at price 1 and with nothing in the way. */
export const printedTerms = (kind: Card.Kind): Terms => ({
  choices: choicesAt(kind, 1, Option.none),
  maybeObstacle: Option.none(),
  price: 1,
});

/** What leaves nothing to decide is chosen automatically. */
export const fill = (round: Round.Round, plan: Plan): Plan => {
  const possible = targets(round, plan.source);

  const chosen = possible.length === plan.amount ? possible : plan.targets;

  if (requiresFunder(round, plan) && !hasFunder(round, plan, chosen)) {
    const able = funders(round, plan);

    if (able.length === 1) {
      return { ...plan, targets: [...able, ...chosen] };
    }
  }

  if (chosen.length < plan.amount) {
    return plan;
  }

  const withTargets = { ...plan, targets: chosen };

  const available = payers(round, withTargets);

  return available.length === cardsToPay(round, plan)
    ? { ...withTargets, payWith: available }
    : withTargets;
};

/** What the target in that place costs. */
const costOf = (round: Round.Round, source: Card.Id, index: number) =>
  Option.match(paymentOf(round, source), {
    onNone: () => 0,
    onSome: (payment) => Round.costAt(payment, round.price + index),
  });

/**
 * What pays for each target. One that pays has to do it for itself: frozen by
 * an earlier payment, it could no longer be straightened.
 */
const payments = (
  round: Round.Round,
  { payWith, source, targets: chosen }: Plan
): readonly (readonly Card.Id[])[] => {
  const others = Array.difference(payWith, chosen);

  const [, shares] = Array.mapAccum(chosen, 0, (used, target, index) => {
    const own = Array.contains(payWith, target) ? [target] : [];
    const next = used + costOf(round, source, index) - own.length;

    return [next, [...own, ...others.slice(used, next)]];
  });

  return shares;
};

interface Played {
  readonly after: Round.Round;
  readonly planned: readonly Move.Move[];
}

const playMoves = (
  round: Round.Round,
  planned: readonly Move.Move[]
): Option.Option<Played> => {
  const played: Result.Result<Round.Round, Round.Refusal> = Array.reduce(
    planned,
    Result.succeed(round),
    (current: Result.Result<Round.Round, Round.Refusal>, move) =>
      Result.map(
        Result.flatMap(current, (before) => Round.play(before, move)),
        (step) => step.round
      )
  );

  return Option.map(Result.getSuccess(played), (after) => ({ after, planned }));
};

const byMostPoints = Order.mapInput(
  Order.flip(Order.Number),
  ({ after }: Played) => after.points
);

/**
 * The moves of a plan. Without targets, it only tilts the card. Two targets go
 * in the order that scores more, since Top counts the cards already upright.
 */
export const moves = (
  round: Round.Round,
  plan: Plan
): Option.Option<readonly Move.Move[]> => {
  const followUps = (chosen: readonly Card.Id[]): readonly Move.Move[] =>
    Option.isSome(aimOf(round, plan.source))
      ? Array.map(chosen, (target) => cases.Aim.make({ target }))
      : Array.zipWith(
          chosen,
          payments(round, { ...plan, targets: chosen }),
          (target, payWith) => cases.Straighten.make({ payWith, target })
        );

  return pipe(
    [plan.targets, Array.reverse(plan.targets)],
    Array.map((chosen) =>
      playMoves(round, [
        cases.Turn.make({ card: plan.source }),
        ...followUps(chosen),
      ])
    ),
    Array.getSomes,
    Array.sortBy(byMostPoints),
    Array.head,
    Option.filter(({ after }) => !Round.requiresAim(after)),
    Option.map(({ after, planned }) =>
      Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"])(after.phase)
        ? [...planned, cases.StopStraightening.make({})]
        : planned
    )
  );
};
