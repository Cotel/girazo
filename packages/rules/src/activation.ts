import { Array, Data, Option, pipe, Result, Schema } from "effect";

import * as Card from "./card.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";

/**
 * Activar una carta que endereza es elegirlo todo antes: cuántas, cuáles y con
 * qué se pagan. De aquí salen las jugadas de siempre; no hay reglas nuevas.
 */
export const PlanSchema = Schema.Struct({
  amount: Schema.Int,
  payWith: Schema.Array(Card.IdSchema),
  source: Card.IdSchema,
  targets: Schema.Array(Card.IdSchema),
});

export type Plan = typeof PlanSchema.Type;

/** Por qué no se puede pagar una opción. */
export type Obstacle = Data.TaggedEnum<{
  FewPayers: { readonly found: number; readonly needed: number };
  FewPoints: { readonly points: number; readonly total: number };
  FewTargets: { readonly found: number };
  FewTurned: { readonly found: number; readonly needed: number };
  NeverFits: { readonly amount: number; readonly total: number };
}>;

export const Obstructed = Data.taggedEnum<Obstacle>();

/** Una de las activaciones que ofrece una carta, con su coste entero. */
export interface Choice {
  readonly amount: number;
  readonly maybeObstacle: Option.Option<Obstacle>;
  readonly payment: Card.Payment;
  readonly total: number;
}

const { cases } = Move.MoveSchema;

/** Enderezar varias seguidas: cada una cuesta uno más que la anterior. */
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

/** La mesa con la carta ya girada, que es como se elige y se paga. */
const tableAfterTurning = (round: Round.Round, source: Card.Id) =>
  Array.map(round.table, (card) =>
    card.id === source ? { ...card, upright: false } : card
  );

const idsOf = (cards: readonly Card.Card[]) => Array.map(cards, ({ id }) => id);

export const targets = (
  round: Round.Round,
  source: Card.Id
): readonly Card.Id[] =>
  idsOf(
    Array.filter(
      round.table,
      (card) => card.id !== source && Round.canBeStraightened(round, card)
    )
  );

/** Cartas con las que se puede pagar sin tocar las elegidas. */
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
            Round.canPay[payment](round, card)
        )
      ),
  });

/** Cuántas cartas hay que elegir para pagar. */
export const cardsToPay = (round: Round.Round, { amount, source }: Plan) =>
  Option.contains(paymentOf(round, source), "Points")
    ? 0
    : totalFor(round.price, amount);

export const isComplete = (round: Round.Round, plan: Plan) =>
  plan.targets.length === plan.amount &&
  plan.payWith.length === cardsToPay(round, plan);

const paymentObstacle: Record<
  Card.Payment,
  (
    round: Round.Round,
    source: Card.Id,
    price: { readonly amount: number; readonly total: number }
  ) => Option.Option<Obstacle>
> = {
  Blocking: (round, source, { amount, total }) => {
    const found = payers(round, { source, targets: [] }).length;
    const needed = total + amount;

    return found < needed
      ? Option.some(Obstructed.FewTurned({ found, needed }))
      : Option.none();
  },
  Points: ({ points }, _source, { total }) =>
    points < total
      ? Option.some(Obstructed.FewPoints({ points, total }))
      : Option.none(),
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
  { amount, payment, total }: Omit<Choice, "maybeObstacle">
): Option.Option<Obstacle> => {
  if (payment === "Blocking" && total + amount > Round.FULL_TABLE) {
    return Option.some(Obstructed.NeverFits({ amount, total }));
  }

  const found = targets(round, source).length;

  return found < amount
    ? Option.some(Obstructed.FewTargets({ found }))
    : paymentObstacle[payment](round, source, { amount, total });
};

/** Las activaciones de una carta al precio de ahora. */
export const choices = (
  round: Round.Round,
  { id, kind }: Card.Card
): readonly Choice[] =>
  Option.match(Card.straightener(kind), {
    onNone: () => [],
    onSome: ({ payment, reach }) =>
      Array.makeBy(reach, (index) => {
        const amount = index + 1;
        const total = totalFor(round.price, amount);
        const choice = { amount, payment, total };

        return { ...choice, maybeObstacle: obstacle(round, id, choice) };
      }),
  });

/** Lo que no deja nada que decidir se elige solo. */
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

/** Las jugadas de un plan. Sin objetivos, solo gira la carta. */
export const moves = (
  round: Round.Round,
  plan: Plan
): Option.Option<readonly Move.Move[]> => {
  const straightenings = Array.map(plan.targets, (target, index) => {
    const paidBefore = totalFor(round.price, index);

    return cases.Straighten.make({
      payWith: plan.payWith.slice(paidBefore, totalFor(round.price, index + 1)),
      target,
    });
  });

  const planned: readonly Move.Move[] = [
    cases.Turn.make({ card: plan.source }),
    ...straightenings,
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
    Round.PhaseSchema.guards.Straightening(phase)
      ? [...planned, cases.StopStraightening.make({})]
      : planned
  );
};
