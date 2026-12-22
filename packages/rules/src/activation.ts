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

/**
 * What is short when the cards paid with and the ones straightened come out of
 * the same pile: only the first figure is written on the card.
 */
interface Shortage extends Bill {
  readonly missing: number;
}

/** Why an option cannot be paid for. */
export type Obstacle = Data.TaggedEnum<{
  FewInPile: { readonly found: number; readonly needed: number };
  FewPayers: { readonly found: number; readonly needed: number };
  FewPoints: { readonly points: number; readonly total: number };
  FewRemovable: Shortage;
  FewSpaces: { readonly found: number; readonly needed: number };
  FewTargets: { readonly found: number };
  FewTurned: { readonly found: number; readonly needed: number };
  NeverFits: { readonly amount: number; readonly total: number };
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

/** Cards that can pay without touching the chosen ones. */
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
            !Array.contains(chosen, card.id) &&
            Round.canPayFor(source, payment, card.id) &&
            Round.canPay[payment](round, card)
        )
      ),
  });

/** How many cards have to be chosen to pay. */
export const cardsToPay = (round: Round.Round, { amount, source }: Plan) => {
  const isPaidWithCards = Option.exists(paymentOf(round, source), (payment) =>
    Array.contains(["Freezing", "Removing", "Turning"], payment)
  );

  return isPaidWithCards ? totalFor(round.price, amount) : 0;
};

export const isComplete = (round: Round.Round, plan: Plan) =>
  plan.targets.length === plan.amount &&
  plan.payWith.length === cardsToPay(round, plan);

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

/** One card cannot both pay and be straightened. */
const shortage = (
  round: Round.Round,
  source: Card.Id,
  { amount, total }: Bill
): Option.Option<Shortage> => {
  const found = payers(round, { source, targets: [] }).length;
  const missing = total + amount - found;

  return missing > 0 ? Option.some({ amount, missing, total }) : Option.none();
};

const paymentObstacle: Record<Means, FindObstacle> = {
  Freezing: (round, source, { amount, total }) => {
    const found = payers(round, { source, targets: [] }).length;
    const needed = total + amount;

    return found < needed
      ? Option.some(Obstructed.FewTurned({ found, needed }))
      : Option.none();
  },
  Cloning: () => Option.none(),
  Drawing: (round, _source, { total }) => fewToDraw(round, total),
  FreezingForRound: () => Option.none(),
  Points: (round, _source, { total }) => fewPoints(round, total),
  Removing: (round, source, bill) =>
    Option.map(shortage(round, source, bill), Obstructed.FewRemovable),
  Turning: (round, source, { total }) => {
    const found = payers(round, { source, targets: [] }).length;

    return found < total
      ? Option.some(Obstructed.FewPayers({ found, needed: total }))
      : Option.none();
  },
};

const obstacle = (
  round: Round.Round,
  source: Card.Id,
  { amount, means, total }: Omit<Choice, "maybeObstacle">
): Option.Option<Obstacle> => {
  if (means === "Freezing" && total + amount > Round.CAPACITY) {
    return Option.some(Obstructed.NeverFits({ amount, total }));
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

/** The activations of a card at the current price. */
export const choices = (
  round: Round.Round,
  { id, kind }: Card.Card
): readonly Choice[] =>
  choicesAt(kind, round.price, (choice) => obstacle(round, id, choice));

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

  if (chosen.length < plan.amount) {
    return plan;
  }

  const withTargets = { ...plan, targets: chosen };

  const available = payers(round, withTargets);

  return available.length === cardsToPay(round, plan)
    ? { ...withTargets, payWith: available }
    : withTargets;
};

/** The moves of a plan. Without targets, it only tilts the card. */
export const moves = (
  round: Round.Round,
  plan: Plan
): Option.Option<readonly Move.Move[]> => {
  const isAiming = Option.isSome(aimOf(round, plan.source));

  const followUps = Array.map(plan.targets, (target, index): Move.Move => {
    if (isAiming) {
      return cases.Aim.make({ target });
    }

    const paidBefore = totalFor(round.price, index);

    return cases.Straighten.make({
      payWith: plan.payWith.slice(paidBefore, totalFor(round.price, index + 1)),
      target,
    });
  });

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

  return Option.map(Result.getSuccess(played), ({ phase }) =>
    Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"])(phase)
      ? [...planned, cases.StopStraightening.make({})]
      : planned
  );
};
