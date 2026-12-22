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
  FewInPile: { readonly found: number; readonly needed: number };
  FewPayers: { readonly found: number; readonly needed: number };
  FewPoints: { readonly points: number; readonly total: number };
  FewRemovable: { readonly found: number; readonly needed: number };
  FewSpaces: { readonly found: number; readonly needed: number };
  FewTargets: { readonly found: number };
  FewTurned: { readonly found: number; readonly needed: number };
  NeverFits: { readonly amount: number; readonly total: number };
}>;

export const Obstructed = Data.taggedEnum<Obstacle>();

/** Lo que hace una carta con las que se eligen. */
export type Means = Card.Aim | Card.Payment;

/** Una de las activaciones que ofrece una carta, con su coste entero. */
export interface Choice {
  readonly amount: number;
  readonly maybeObstacle: Option.Option<Obstacle>;
  readonly means: Means;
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

const aimOf = (round: Round.Round, source: Card.Id) =>
  Option.flatMap(Round.findCard(round, source), ({ kind }) => Card.aim(kind));

export const meansOf = (
  round: Round.Round,
  source: Card.Id
): Option.Option<Means> =>
  Option.orElse(paymentOf(round, source), () => aimOf(round, source));

/** Si usarla deja congelada alguna carta. */
export const freezes = (means: Means) =>
  means === "Freezing" || means === "FreezingForRound";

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
  Option.isSome(aimOf(round, source))
    ? Round.aimTargets(round, source)
    : idsOf(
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
            Round.canPayFor(source, payment, card.id) &&
            Round.canPay[payment](round, card)
        )
      ),
  });

/** Cuántas cartas hay que elegir para pagar. */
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
  price: { readonly amount: number; readonly total: number }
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
  Removing: (round, source, { amount, total }) => {
    const found = payers(round, { source, targets: [] }).length - amount;

    return found < total
      ? Option.some(Obstructed.FewRemovable({ found, needed: total }))
      : Option.none();
  },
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

/** Las activaciones de una carta al precio de ahora. */
export const choices = (
  round: Round.Round,
  { id, kind }: Card.Card
): readonly Choice[] =>
  choicesAt(kind, round.price, (choice) => obstacle(round, id, choice));

/** Qué impide a Ola o a Nube pagar con puntos su efecto. */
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

/** Las cifras que se escriben en una carta. */
export interface Terms {
  readonly choices: readonly Choice[];
  /** Lo que impide pagar con puntos el efecto de Ola o de Nube. */
  readonly maybeObstacle: Option.Option<Obstacle>;
  readonly price: number;
}

export const terms = (round: Round.Round, card: Card.Card): Terms => ({
  choices: choices(round, card),
  maybeObstacle: soloObstacle(round, card.kind),
  price: round.price,
});

/** Fuera de la mesa: a precio 1 y sin nada que lo impida. */
export const printedTerms = (kind: Card.Kind): Terms => ({
  choices: choicesAt(kind, 1, Option.none),
  maybeObstacle: Option.none(),
  price: 1,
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
