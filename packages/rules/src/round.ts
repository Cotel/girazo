import { Array, Data, Option, pipe, Result, Schema } from "effect";

import * as Card from "./card.ts";
import * as Move from "./move.ts";

export const TURNS = 4;

export const GOAL = 32;

const OPENING_HAND = 3;

/** Cartas en la mesa en el último turno. */
export const FULL_TABLE = OPENING_HAND + TURNS - 1;

const STAR_POINTS = 3;

const EYE_POINTS = 2;

const UPRIGHT_EYE_POINTS = 3;

const BLOCKED_PENALTY = 2;

export const PhaseSchema = Schema.TaggedUnion({
  ChoosingFree: {},
  Finished: {},
  Playing: {},
  Straightening: { left: Schema.Int, source: Card.IdSchema },
});

export type Phase = typeof PhaseSchema.Type;

export const RoundSchema = Schema.Struct({
  drawPile: Schema.Array(Card.KindSchema),
  phase: PhaseSchema,
  points: Schema.Int,
  price: Schema.Int,
  table: Schema.Array(Card.CardSchema),
  turn: Schema.Int,
});

export type Round = typeof RoundSchema.Type;

/** Lo que ha pasado en una jugada, para que la pantalla lo cuente. */
export type Happening = Data.TaggedEnum<{
  Arrived: { readonly card: Card.Id };
  Blocked: { readonly card: Card.Id };
  Penalized: { readonly card: Card.Id; readonly points: number };
  Scored: { readonly card: Card.Id; readonly points: number };
  Spent: { readonly card: Card.Id; readonly points: number };
  Straightened: { readonly card: Card.Id };
  Turned: { readonly card: Card.Id };
}>;

export const Happened = Data.taggedEnum<Happening>();

export type Refusal = Data.TaggedEnum<{
  CannotStraighten: { readonly card: Card.Id };
  CannotTurn: { readonly card: Card.Id };
  WrongPayment: { readonly price: number };
  WrongPhase: { readonly phase: Phase };
}>;

export const Refused = Data.taggedEnum<Refusal>();

export interface Step {
  readonly happenings: readonly Happening[];
  readonly round: Round;
}

export const deal = (order: readonly Card.Kind[]): Round => ({
  drawPile: Array.drop(order, OPENING_HAND),
  phase: PhaseSchema.cases.Playing.make({}),
  points: 0,
  price: 1,
  table: Array.map(Array.take(order, OPENING_HAND), Card.arrive),
  turn: 1,
});

export const findCard = (round: Round, id: Card.Id) =>
  Array.findFirst(round.table, (card) => card.id === id);

const updateCards = (
  round: Round,
  ids: readonly Card.Id[],
  update: (card: Card.Card) => Card.Card
): readonly Card.Card[] =>
  Array.map(round.table, (card) =>
    Array.contains(ids, card.id) ? update(card) : card
  );

export const canBeStraightened = (round: Round, card: Card.Card) =>
  !card.upright && !Card.isBlocked(card, round.turn);

/** Cómo se paga ahora mismo, si hay una carta enderezando otras. */
export const payment = (round: Round) =>
  pipe(
    Option.liftPredicate(round.phase, PhaseSchema.guards.Straightening),
    Option.flatMap(({ source }) => findCard(round, source)),
    Option.flatMap((card) => Card.straightener(card.kind)),
    Option.map((straightener) => straightener.payment)
  );

export const canPay = {
  Blocking: (round: Round, card: Card.Card) =>
    !card.upright && !Card.wasBlockedIn(card, round.turn),
  Points: () => false,
  Turning: (_round: Round, card: Card.Card) => card.upright,
};

/** Cartas con las que se puede pagar por enderezar `target`. */
export const payers = (round: Round, target: Card.Id): readonly Card.Id[] =>
  Option.match(payment(round), {
    onNone: () => [],
    onSome: (kind) =>
      pipe(
        round.table,
        Array.filter((card) => card.id !== target && canPay[kind](round, card)),
        Array.map((card) => card.id)
      ),
  });

const isAffordable = (round: Round, target: Card.Id) =>
  Option.exists(payment(round), (kind) =>
    kind === "Points"
      ? round.points >= round.price
      : payers(round, target).length >= round.price
  );

/** Cartas que se pueden enderezar en este momento. */
export const targets = (round: Round): readonly Card.Id[] => {
  const straightenable = pipe(
    round.table,
    Array.filter((card) => canBeStraightened(round, card)),
    Array.map((card) => card.id)
  );

  return PhaseSchema.match(round.phase, {
    ChoosingFree: () => straightenable,
    Finished: () => [],
    Playing: () => [],
    Straightening: ({ source }) =>
      Array.filter(
        straightenable,
        (id) => id !== source && isAffordable(round, id)
      ),
  });
};

/** Puntos que dan ahora mismo los ojos de pie si acaba el turno. */
export const uprightEyes = (round: Round) =>
  Array.filter(round.table, (card) => card.kind === "Eye" && card.upright);

/** Cartas que restarían puntos si la ronda acabara ahora. */
export const penalized = (round: Round) =>
  Array.filter(round.table, (card) => Card.wasBlockedIn(card, round.turn));

/** Puntos que da una carta al girarla, contando cómo está la mesa. */
export const pointsForTurning = (round: Round, card: Card.Card) => {
  const points: Record<Card.Kind, number> = {
    Arch: 0,
    Eye: EYE_POINTS,
    Flower: Card.countTurned(round.table) + 1,
    GreenArrows: 0,
    RedArrows: 0,
    Star: STAR_POINTS,
  };

  return points[card.kind];
};

export const hasWon = (round: Round) => round.points >= GOAL;

const settle = (round: Round): Round =>
  PhaseSchema.guards.Straightening(round.phase) &&
  (round.phase.left === 0 || Array.isReadonlyArrayEmpty(targets(round)))
    ? { ...round, phase: PhaseSchema.cases.Playing.make({}) }
    : round;

const turnCard = (round: Round, id: Card.Id): Result.Result<Step, Refusal> => {
  if (!PhaseSchema.guards.Playing(round.phase)) {
    return Result.fail(Refused.WrongPhase({ phase: round.phase }));
  }

  return pipe(
    findCard(round, id),
    Option.filter((card) => card.upright),
    Result.fromOption(() => Refused.CannotTurn({ card: id })),
    Result.map((card) => {
      const points = pointsForTurning(round, card);

      const turned: Round = {
        ...round,
        phase: Option.match(Card.straightener(card.kind), {
          onNone: () => round.phase,
          onSome: ({ reach }) =>
            PhaseSchema.cases.Straightening.make({ left: reach, source: id }),
        }),
        points: round.points + points,
        table: updateCards(round, [id], (current) => ({
          ...current,
          upright: false,
        })),
      };

      return {
        happenings: [
          Happened.Turned({ card: id }),
          ...(points > 0 ? [Happened.Scored({ card: id, points })] : []),
        ],
        round: settle(turned),
      };
    })
  );
};

const straightenFree = (
  round: Round,
  target: Card.Id
): Result.Result<Step, Refusal> => {
  if (!PhaseSchema.guards.ChoosingFree(round.phase)) {
    return Result.fail(Refused.WrongPhase({ phase: round.phase }));
  }

  if (!Array.contains(targets(round), target)) {
    return Result.fail(Refused.CannotStraighten({ card: target }));
  }

  return Result.succeed({
    happenings: [Happened.Straightened({ card: target })],
    round: {
      ...round,
      phase: PhaseSchema.cases.Playing.make({}),
      table: updateCards(round, [target], (card) => ({
        ...card,
        upright: true,
      })),
    },
  });
};

interface Charge {
  readonly happenings: readonly Happening[];
  readonly round: Round;
}

const charge: Record<
  Card.Payment,
  (round: Round, source: Card.Id, payWith: readonly Card.Id[]) => Charge
> = {
  Blocking: (round, _source, payWith) => ({
    happenings: Array.map(payWith, (card) => Happened.Blocked({ card })),
    round: {
      ...round,
      table: updateCards(round, payWith, (card) =>
        Card.block(card, round.turn)
      ),
    },
  }),
  Points: (round, source) => ({
    happenings: [Happened.Spent({ card: source, points: round.price })],
    round: { ...round, points: round.points - round.price },
  }),
  Turning: (round, _source, payWith) => ({
    happenings: Array.map(payWith, (card) => Happened.Turned({ card })),
    round: {
      ...round,
      table: updateCards(round, payWith, (card) => ({
        ...card,
        upright: false,
      })),
    },
  }),
};

const isExactPayment = (
  round: Round,
  kind: Card.Payment,
  { payWith, target }: { payWith: readonly Card.Id[]; target: Card.Id }
) => {
  if (kind === "Points") {
    return Array.isReadonlyArrayEmpty(payWith);
  }

  const available = payers(round, target);

  return (
    Array.dedupe(payWith).length === round.price &&
    payWith.length === round.price &&
    Array.every(payWith, (id) => Array.contains(available, id))
  );
};

const straighten = (
  round: Round,
  move: { payWith: readonly Card.Id[]; target: Card.Id }
): Result.Result<Step, Refusal> => {
  const { phase } = round;

  const maybeKind = payment(round);

  if (!PhaseSchema.guards.Straightening(phase) || Option.isNone(maybeKind)) {
    return Result.fail(Refused.WrongPhase({ phase }));
  }

  if (!Array.contains(targets(round), move.target)) {
    return Result.fail(Refused.CannotStraighten({ card: move.target }));
  }

  if (!isExactPayment(round, maybeKind.value, move)) {
    return Result.fail(Refused.WrongPayment({ price: round.price }));
  }

  const paid = charge[maybeKind.value](round, phase.source, move.payWith);

  return Result.succeed({
    happenings: [
      ...paid.happenings,
      Happened.Straightened({ card: move.target }),
    ],
    round: settle({
      ...paid.round,
      phase: PhaseSchema.cases.Straightening.make({
        left: phase.left - 1,
        source: phase.source,
      }),
      price: round.price + 1,
      table: updateCards(paid.round, [move.target], (card) => ({
        ...card,
        upright: true,
      })),
    }),
  });
};

const stopStraightening = (round: Round): Result.Result<Step, Refusal> =>
  PhaseSchema.guards.Straightening(round.phase)
    ? Result.succeed({
        happenings: [],
        round: { ...round, phase: PhaseSchema.cases.Playing.make({}) },
      })
    : Result.fail(Refused.WrongPhase({ phase: round.phase }));

const finish = (round: Round): Step => {
  const penalties = penalized(round);

  return {
    happenings: Array.map(penalties, ({ id }) =>
      Happened.Penalized({ card: id, points: BLOCKED_PENALTY })
    ),
    round: {
      ...round,
      phase: PhaseSchema.cases.Finished.make({}),
      points: round.points - penalties.length * BLOCKED_PENALTY,
    },
  };
};

const startNextTurn = (round: Round): Step => {
  const arriving = Array.map(Array.take(round.drawPile, 1), (kind) =>
    Card.arrive(kind, round.table.length)
  );

  const next: Round = {
    ...round,
    drawPile: Array.drop(round.drawPile, 1),
    phase: PhaseSchema.cases.ChoosingFree.make({}),
    price: 1,
    table: [...round.table, ...arriving],
    turn: round.turn + 1,
  };

  return {
    happenings: Array.map(arriving, ({ id }) => Happened.Arrived({ card: id })),
    round: Array.isReadonlyArrayEmpty(targets(next))
      ? { ...next, phase: PhaseSchema.cases.Playing.make({}) }
      : next,
  };
};

const endTurn = (round: Round): Result.Result<Step, Refusal> => {
  if (!PhaseSchema.guards.Playing(round.phase)) {
    return Result.fail(Refused.WrongPhase({ phase: round.phase }));
  }

  const eyes = uprightEyes(round);

  const scored: Round = {
    ...round,
    points: round.points + eyes.length * UPRIGHT_EYE_POINTS,
  };

  const { happenings, round: next } =
    round.turn === TURNS ? finish(scored) : startNextTurn(scored);

  return Result.succeed({
    happenings: [
      ...Array.map(eyes, ({ id }) =>
        Happened.Scored({ card: id, points: UPRIGHT_EYE_POINTS })
      ),
      ...happenings,
    ],
    round: next,
  });
};

export const play = (
  round: Round,
  move: Move.Move
): Result.Result<Step, Refusal> =>
  Move.MoveSchema.match(move, {
    EndTurn: () => endTurn(round),
    StopStraightening: () => stopStraightening(round),
    Straighten: (straightening) => straighten(round, straightening),
    StraightenFree: ({ target }) => straightenFree(round, target),
    Turn: ({ card }) => turnCard(round, card),
  });
