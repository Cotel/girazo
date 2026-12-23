import { Array, Data, Option, pipe, Result, Schema } from "effect";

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
  FewTurned: { readonly missing: number; readonly total: number };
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
  readonly total: number;
}

const { cases } = Move.MoveSchema;

/** Straightening several in a row: each costs one more than the last. */
export const totalFor = (price: number, amount: number) =>
  amount * price + (amount * (amount - 1)) / 2;

export const start = (source: Card.Id, amount: number): Plan => ({
  amount,
  payWith: [],
  source,
  targets: [],
});

const paymentOf = (round: Round.Round, source: Card.Id) =>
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

const isSpring = (round: Round.Round, id: Card.Id) =>
  Option.exists(Round.findCard(round, id), ({ kind }) => kind === "Spring");

/** Flame can pay for its second target with the first Spring's points. */
export const requiresSpring = (round: Round.Round, { amount, source }: Plan) =>
  amount === 2 &&
  round.points < totalFor(round.price, amount) &&
  Option.contains(paymentOf(round, source), "Points");

/** With both chosen the next pick replaces the first, so only the last stays. */
export const targetOptions = (round: Round.Round, plan: Plan) => {
  const available = targets(round, plan.source);
  const last = Array.last(plan.targets);

  return requiresSpring(round, plan) &&
    Option.exists(last, (id) => !isSpring(round, id))
    ? Array.filter(available, (id) => isSpring(round, id))
    : available;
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
export const cardsToPay = (round: Round.Round, { amount, source }: Plan) => {
  const isPaidWithCards = Option.exists(paymentOf(round, source), (payment) =>
    Array.contains(["Freezing", "Removing"], payment)
  );

  return isPaidWithCards ? totalFor(round.price, amount) : 0;
};

export const isComplete = (round: Round.Round, plan: Plan) =>
  plan.targets.length === plan.amount &&
  plan.payWith.length === cardsToPay(round, plan) &&
  (plan.amount !== 0 ||
    !Option.contains(aimOf(round, plan.source), "Turning") ||
    Array.isReadonlyArrayEmpty(targets(round, plan.source))) &&
  (!requiresSpring(round, plan) ||
    Array.some(plan.targets, (id) => isSpring(round, id)));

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

const fewToDraw = (
  round: Round.Round,
  needed: number
): Option.Option<Obstacle> => {
  const spaces = Round.freeSpaces(round);
  const inPile = round.drawPile.length;

  if (inPile < needed) {
    return Option.some(Obstructed.FewInPile({ found: inPile, needed }));
  }

  return spaces < needed
    ? Option.some(Obstructed.FewSpaces({ found: spaces, needed }))
    : Option.none();
};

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
      Obstructed.FewTurned({ missing, total })
    ),
  Cloning: () => Option.none(),
  Drawing: (round, _source, { total }) => fewToDraw(round, total),
  FreezingForRound: () => Option.none(),
  Points: (round, source, { amount, total }) => {
    const canFundSecond =
      amount === 2 &&
      round.points >= round.price &&
      round.points + Round.SPRING_RETURN_POINTS >= total &&
      Array.some(targets(round, source), (id) => isSpring(round, id));

    return canFundSecond ? Option.none() : fewPoints(round, total);
  },
  Removing: (round, source, { amount, total }) =>
    Option.map(missingCards(round, source, total + amount), (missing) =>
      Obstructed.FewRemovable({ amount, missing, total })
    ),
  Straightening: () => Option.none(),
  Turning: () => Option.none(),
};

const obstacle = (
  round: Round.Round,
  source: Card.Id,
  { amount, means, total }: Omit<Choice, "maybeObstacle">
): Option.Option<Obstacle> => {
  if (means === "Freezing" && total > Round.CAPACITY) {
    return Option.some(Obstructed.NeverFits({ total }));
  }

  if (means === "Cloning" && Round.freeSpaces(round) === 0) {
    return Option.some(Obstructed.FewSpaces({ found: 0, needed: 1 }));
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
  findObstacle: (
    choice: Omit<Choice, "maybeObstacle">
  ) => Option.Option<Obstacle>
): readonly Choice[] =>
  Option.match(abilityOf(kind), {
    onNone: () => [],
    onSome: ({ means, reach }) =>
      Array.makeBy(reach, (index) => {
        const amount = index + 1;

        const total = Option.isSome(Card.aim(kind))
          ? 0
          : totalFor(price, amount);

        const choice = { amount, means, total };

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

/** What stops Wave or Cloud from paying for their effect with points. */
const soloObstacle = (
  round: Round.Round,
  kind: Card.Kind
): Option.Option<Obstacle> => {
  if (kind === "Wave") {
    return fewPoints(round, round.price);
  }

  return kind === "Cloud"
    ? Option.orElse(fewPoints(round, round.price), () => fewToDraw(round, 1))
    : Option.none();
};

/** The figures written on a card. */
export interface Terms {
  readonly choices: readonly Choice[];
  /** What stops the effect of Wave or Cloud from being paid with points. */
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

  if (
    requiresSpring(round, plan) &&
    !Array.some(chosen, (id) => isSpring(round, id))
  ) {
    const springs = Array.filter(possible, (id) => isSpring(round, id));

    if (springs.length === 1) {
      return { ...plan, targets: [...springs, ...chosen] };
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

/**
 * What pays for each target. One that pays has to do it for itself: frozen by
 * an earlier payment, it could no longer be straightened.
 */
const payments = (
  { price }: Round.Round,
  { payWith, targets: chosen }: Plan
): readonly (readonly Card.Id[])[] => {
  const others = Array.difference(payWith, chosen);

  const [, shares] = Array.mapAccum(chosen, 0, (used, target, index) => {
    const own = Array.contains(payWith, target) ? [target] : [];
    const next = used + price + index - own.length;

    return [next, [...own, ...others.slice(used, next)]];
  });

  return shares;
};

/** The moves of a plan. Without targets, it only tilts the card. */
export const moves = (
  round: Round.Round,
  plan: Plan
): Option.Option<readonly Move.Move[]> => {
  const isAiming = Option.isSome(aimOf(round, plan.source));

  const ordered =
    requiresSpring(round, plan) &&
    Option.exists(Array.head(plan.targets), (id) => !isSpring(round, id))
      ? Array.reverse(plan.targets)
      : plan.targets;

  const followUps = isAiming
    ? Array.map(plan.targets, (target) => cases.Aim.make({ target }))
    : Array.zipWith(ordered, payments(round, plan), (target, payWith) =>
        cases.Straighten.make({ payWith, target })
      );

  const planned: readonly Move.Move[] = [
    cases.Turn.make({ card: plan.source }),
    ...followUps,
  ];

  const played: Result.Result<Round.Round, Round.Refusal> = Array.reduce(
    planned,
    Result.succeed(round),
    (current: Result.Result<Round.Round, Round.Refusal>, move) =>
      Result.map(
        Result.flatMap(current, (before) => Round.play(before, move)),
        (step) => step.round
      )
  );

  return pipe(
    Result.getSuccess(played),
    Option.filter((after) => !Round.requiresAim(after)),
    Option.map(({ phase }) =>
      Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"])(phase)
        ? [...planned, cases.StopStraightening.make({})]
        : planned
    )
  );
};
