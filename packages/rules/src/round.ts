import { Array, Data, Option, pipe, Result, Schema } from "effect";

import * as Card from "./card.ts";
import * as Move from "./move.ts";

export const TURNS = 4;

const OPENING_HAND = 3;

/** Cards seen in a round if none puts more on the table. */
export const DEALT = OPENING_HAND + TURNS - 1;

/** Cards that fit on the table. */
export const CAPACITY = 9;

const STAR_POINTS = 3;

const EYE_POINTS = 2;

const UPRIGHT_EYE_POINTS = 3;

const WAVE_POINTS = 2;

const WAVE_RETURN_POINTS = 1;

const LIGHTNING_POINTS = 7;

const CHERRY_POINTS = 2;

const SPIDER_POINTS = 7;

const RAIN_POINTS = 1;

const MOUTH_POINTS = 4;

const SUN_POINTS = 8;

const MOUNTAIN_POINTS = 2;

const SPIRAL_POINTS = 2;

const SPIRAL_LIMIT = 8;

export const PhaseSchema = Schema.TaggedUnion({
  Aiming: { source: Card.IdSchema },
  /** `maybeArrived`: with a full table or no deck left, none arrives. */
  ChoosingFree: { maybeArrived: Schema.Option(Card.IdSchema) },
  Finished: {},
  Playing: {},
  Straightening: { left: Schema.Int, source: Card.IdSchema },
});

export type Phase = typeof PhaseSchema.Type;

export const RoundSchema = Schema.Struct({
  /** Cards that have been on the table: it numbers the next one. */
  arrivals: Schema.Int,
  drawPile: Schema.Array(Card.KindSchema),
  /** Cherry: the next activation that scores counts double. */
  isDoubling: Schema.Boolean,
  phase: PhaseSchema,
  points: Schema.Int,
  price: Schema.Int,
  table: Schema.Array(Card.CardSchema),
  turn: Schema.Int,
});

export type Round = typeof RoundSchema.Type;

/** What happened in a move, for the screen to tell. */
export type Happening = Data.TaggedEnum<{
  Arrived: { readonly card: Card.Id };
  Frozen: { readonly card: Card.Id };
  Cloned: { readonly card: Card.Id; readonly from: Card.Id };
  Removed: { readonly card: Card.Id };
  Scored: { readonly card: Card.Id; readonly points: number };
  Spent: { readonly card: Card.Id; readonly points: number };
  Straightened: { readonly card: Card.Id };
  Turned: { readonly card: Card.Id };
}>;

export const Happened = Data.taggedEnum<Happening>();

export type Refusal = Data.TaggedEnum<{
  CannotAim: { readonly card: Card.Id };
  CannotDraw: { readonly card: Card.Id };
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
  arrivals: Math.min(order.length, OPENING_HAND),
  drawPile: Array.drop(order, OPENING_HAND),
  isDoubling: false,
  phase: PhaseSchema.cases.Playing.make({}),
  points: 0,
  price: 1,
  table: Array.map(Array.take(order, OPENING_HAND), Card.arrive),
  turn: 1,
});

export const findCard = (round: Round, id: Card.Id) =>
  Array.findFirst(round.table, (card) => card.id === id);

/** Past the last turn: frozen until the round ends. */
const ROUND_END = TURNS + 1;

const freezeNow = (card: Card.Card, turn: number) =>
  Card.freeze(card, { through: turn + 1 });

const updateCards = (
  round: Round,
  ids: readonly Card.Id[],
  update: (card: Card.Card) => Card.Card
): readonly Card.Card[] =>
  Array.map(round.table, (card) =>
    Array.contains(ids, card.id) ? update(card) : card
  );

/** Adds the points of an activation, doubled if Cherry was waiting for them. */
const score = (round: Round, card: Card.Id, points: number): Step => {
  if (points <= 0) {
    return { happenings: [], round };
  }

  const gained = round.isDoubling ? points * 2 : points;

  return {
    happenings: [Happened.Scored({ card, points: gained })],
    round: { ...round, isDoubling: false, points: round.points + gained },
  };
};

interface Arrival {
  readonly arrived: readonly Card.Card[];
  readonly round: Round;
}

const arriveFromPile = (
  round: Round,
  amount: number,
  pose: { readonly upright: boolean }
): Arrival => {
  const arrived = Array.map(
    Array.take(round.drawPile, amount),
    (kind, index) => ({ ...Card.arrive(kind, round.arrivals + index), ...pose })
  );

  return {
    arrived,
    round: {
      ...round,
      arrivals: round.arrivals + arrived.length,
      drawPile: Array.drop(round.drawPile, amount),
      table: [...round.table, ...arrived],
    },
  };
};

const saidArrived = (cards: readonly Card.Card[]) =>
  Array.map(cards, ({ id }) => Happened.Arrived({ card: id }));

export const freeSpaces = (round: Round) => CAPACITY - round.table.length;

export const canBeStraightened = (round: Round, card: Card.Card) =>
  !card.upright && !Card.isFrozen(card, round.turn);

/** How payment works right now, if a card is straightening others. */
export const payment = (round: Round) =>
  pipe(
    Option.liftPredicate(round.phase, PhaseSchema.guards.Straightening),
    Option.flatMap(({ source }) => findCard(round, source)),
    Option.flatMap((card) => Card.straightener(card.kind)),
    Option.map((straightener) => straightener.payment)
  );

export const canPay = {
  Freezing: (round: Round, card: Card.Card) =>
    !card.upright && !Card.isFrozenPast(card, round.turn),
  Drawing: () => false,
  Points: () => false,
  Removing: () => true,
  Turning: ({ turn }: Round, card: Card.Card) =>
    card.upright && !Card.isHeldUpright(card, turn),
};

/** Mouth eats others, never itself. Sprout can freeze itself. */
export const canPayFor = (source: Card.Id, kind: Card.Payment, card: Card.Id) =>
  kind !== "Removing" || card !== source;

/** Whether the card being straightened can be one of those that pay for it. */
export const paysForItself = (kind: Card.Payment) => kind === "Freezing";

/** Cards that can pay for straightening `target`. */
export const payers = (round: Round, target: Card.Id): readonly Card.Id[] =>
  Option.match(
    Option.all([
      payment(round),
      Option.liftPredicate(round.phase, PhaseSchema.guards.Straightening),
    ]),
    {
      onNone: () => [],
      onSome: ([kind, { source }]) =>
        pipe(
          round.table,
          Array.filter(
            (card) =>
              (card.id !== target || paysForItself(kind)) &&
              canPayFor(source, kind, card.id) &&
              canPay[kind](round, card)
          ),
          Array.map((card) => card.id)
        ),
    }
  );

export const canDraw = (round: Round, amount: number) =>
  round.drawPile.length >= amount && freeSpaces(round) >= amount;

const isAffordable = (round: Round, target: Card.Id) => {
  const affords: Record<Card.Payment, () => boolean> = {
    Freezing: () => payers(round, target).length >= round.price,
    Drawing: () => canDraw(round, round.price),
    Points: () => round.points >= round.price,
    Removing: () => payers(round, target).length >= round.price,
    Turning: () => payers(round, target).length >= round.price,
  };

  return Option.exists(payment(round), (kind) => affords[kind]());
};

const canAim: Record<Card.Aim, (round: Round, card: Card.Card) => boolean> = {
  Cloning: (round, { kind }) => kind !== "Butterfly" && freeSpaces(round) > 0,
  FreezingForRound: canBeStraightened,
};

/** Cards that Butterfly can clone or Spider can freeze. */
export const aimTargets = (round: Round, source: Card.Id): readonly Card.Id[] =>
  pipe(
    findCard(round, source),
    Option.flatMap(({ kind }) => Card.aim(kind)),
    Option.match({
      onNone: () => [],
      onSome: (aim) =>
        pipe(
          round.table,
          Array.filter(
            (card) => card.id !== source && canAim[aim](round, card)
          ),
          Array.map(({ id }) => id)
        ),
    })
  );

/** Cards that can be chosen right now. */
export const targets = (round: Round): readonly Card.Id[] => {
  const straightenable = pipe(
    round.table,
    Array.filter((card) => canBeStraightened(round, card)),
    Array.map((card) => card.id)
  );

  return PhaseSchema.match(round.phase, {
    Aiming: ({ source }) => aimTargets(round, source),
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

/** Points the upright Eyes would give if the turn ended now. */
export const uprightEyes = (round: Round) =>
  Array.filter(round.table, (card) => card.kind === "Eye" && card.upright);

/** Points a card gives when tilted, not counting a pending double. */
const basePoints: Record<Card.Kind, (round: Round) => number> = {
  Arch: () => 0,
  Butterfly: () => 0,
  Cherry: () => CHERRY_POINTS,
  Cloud: () => 0,
  Eye: () => EYE_POINTS,
  Flower: ({ table }) => Card.countTurned(table) + 1,
  GreenArrows: () => 0,
  Lightning: () => LIGHTNING_POINTS,
  Moon: freeSpaces,
  // The one being tilted is upright until now: it does not count.
  Mountain: ({ table }) =>
    (table.length - Card.countTurned(table) - 1) * MOUNTAIN_POINTS,
  Mouth: () => 0,
  Rain: () => 0,
  RedArrows: () => 0,
  Spider: () => 0,
  Spiral: ({ price }) => Math.min(SPIRAL_LIMIT, price * SPIRAL_POINTS),
  Star: () => STAR_POINTS,
  Sun: ({ drawPile }) => Math.max(0, SUN_POINTS - drawPile.length),
  Wave: () => WAVE_POINTS,
};

/** Points a card would give if tilted now, counting the table as it is. */
export const pointsForTurning = (round: Round, { kind }: Card.Card) =>
  basePoints[kind](round) * (round.isDoubling ? 2 : 1);

const isChoosing = ({ phase }: Round) =>
  PhaseSchema.isAnyOf(["Aiming", "Straightening"])(phase);

/** Straightens or aims at no more cards. */
export const stopChoosing = (round: Round): Round =>
  isChoosing(round)
    ? { ...round, phase: PhaseSchema.cases.Playing.make({}) }
    : round;

const settle = (round: Round): Round => {
  const isSpent =
    PhaseSchema.guards.Straightening(round.phase) && round.phase.left === 0;

  return isSpent || Array.isReadonlyArrayEmpty(targets(round))
    ? stopChoosing(round)
    : round;
};

const phaseAfterTurning = ({ id, kind }: Card.Card): Phase => {
  const { Aiming, Playing, Straightening } = PhaseSchema.cases;

  return pipe(
    Card.straightener(kind),
    Option.map(({ reach }): Phase =>
      Straightening.make({ left: reach, source: id })
    ),
    Option.orElse(() =>
      Option.map(Card.aim(kind), (): Phase => Aiming.make({ source: id }))
    ),
    Option.getOrElse((): Phase => Playing.make({}))
  );
};

/** Cloud does not tilt for its effect: it only pays and puts a card down. */
export const canBeTurned = ({ turn }: Round, card: Card.Card) =>
  card.upright && card.kind !== "Cloud" && !Card.isHeldUpright(card, turn);

const turnCard = (round: Round, id: Card.Id): Result.Result<Step, Refusal> => {
  if (!PhaseSchema.guards.Playing(round.phase)) {
    return Result.fail(Refused.WrongPhase({ phase: round.phase }));
  }

  return pipe(
    findCard(round, id),
    Option.filter((card) => canBeTurned(round, card)),
    Result.fromOption(() => Refused.CannotTurn({ card: id })),
    Result.map((card) => {
      const freezesItself = card.kind === "Lightning";

      const scored = score(round, id, basePoints[card.kind](round));

      const turned: Round = {
        ...scored.round,
        isDoubling: card.kind === "Cherry" || scored.round.isDoubling,
        phase: phaseAfterTurning(card),
        table: updateCards(round, [id], (current) => {
          const flat = { ...current, upright: false };

          return freezesItself ? freezeNow(flat, round.turn) : flat;
        }),
      };

      return {
        happenings: [
          Happened.Turned({ card: id }),
          ...(freezesItself ? [Happened.Frozen({ card: id })] : []),
          ...scored.happenings,
        ],
        round: settle(turned),
      };
    })
  );
};

/**
 * An activation that pays the shared price with points, without tilting the
 * card.
 */
const payPrice = (round: Round, card: Card.Id): Step => ({
  happenings: [Happened.Spent({ card, points: round.price })],
  round: {
    ...round,
    points: round.points - round.price,
    price: round.price + 1,
  },
});

export const canDrawWith = (round: Round, { kind }: Card.Card) =>
  kind === "Cloud" && round.points >= round.price && canDraw(round, 1);

const drawCard = (round: Round, id: Card.Id): Result.Result<Step, Refusal> => {
  if (!PhaseSchema.guards.Playing(round.phase)) {
    return Result.fail(Refused.WrongPhase({ phase: round.phase }));
  }

  return pipe(
    findCard(round, id),
    Option.filter((card) => canDrawWith(round, card)),
    Result.fromOption(() => Refused.CannotDraw({ card: id })),
    Result.map(() => {
      const paid = payPrice(round, id);
      const drawn = arriveFromPile(paid.round, 1, { upright: true });

      return {
        happenings: [...paid.happenings, ...saidArrived(drawn.arrived)],
        round: drawn.round,
      };
    })
  );
};

export const canStraightenItself = (round: Round, card: Card.Card) =>
  card.kind === "Wave" &&
  canBeStraightened(round, card) &&
  round.points >= round.price;

const straightenItself = (
  round: Round,
  id: Card.Id
): Result.Result<Step, Refusal> => {
  if (!PhaseSchema.guards.Playing(round.phase)) {
    return Result.fail(Refused.WrongPhase({ phase: round.phase }));
  }

  return pipe(
    findCard(round, id),
    Option.filter((card) => canStraightenItself(round, card)),
    Result.fromOption(() => Refused.CannotStraighten({ card: id })),
    Result.map(() => {
      const paid = payPrice(round, id);
      const scored = score(paid.round, id, WAVE_RETURN_POINTS);

      return {
        happenings: [
          ...paid.happenings,
          Happened.Straightened({ card: id }),
          ...scored.happenings,
        ],
        round: {
          ...scored.round,
          table: updateCards(round, [id], (card) => ({
            ...card,
            upright: true,
          })),
        },
      };
    })
  );
};

const aimEffect: Record<
  Card.Aim,
  (
    round: Round,
    move: { readonly source: Card.Id; readonly target: Card.Card }
  ) => Step
> = {
  Cloning: (round, { source, target }) => {
    const clone: Card.Card = {
      ...Card.arrive(target.kind, round.arrivals),
      isClone: true,
    };

    return {
      happenings: [Happened.Cloned({ card: clone.id, from: source })],
      round: {
        ...round,
        arrivals: round.arrivals + 1,
        table: [...round.table, clone],
      },
    };
  },
  FreezingForRound: (round, { source, target: { id } }) => {
    const scored = score(round, source, SPIDER_POINTS);

    return {
      happenings: [Happened.Frozen({ card: id }), ...scored.happenings],
      round: {
        ...scored.round,
        table: updateCards(round, [id], (card) =>
          Card.freeze(card, { through: ROUND_END })
        ),
      },
    };
  },
};

const takeAim = (
  round: Round,
  target: Card.Id
): Result.Result<Step, Refusal> => {
  const { phase } = round;

  if (!PhaseSchema.guards.Aiming(phase)) {
    return Result.fail(Refused.WrongPhase({ phase }));
  }

  const { source } = phase;

  return Option.gen(function* aimAtCard() {
    const { kind } = yield* findCard(round, source);
    const aim = yield* Card.aim(kind);

    const aimed = yield* Option.filter(findCard(round, target), ({ id }) =>
      Array.contains(aimTargets(round, source), id)
    );

    return aimEffect[aim](
      { ...round, phase: PhaseSchema.cases.Playing.make({}) },
      { source, target: aimed }
    );
  }).pipe(Result.fromOption(() => Refused.CannotAim({ card: target })));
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

const charge: Record<
  Card.Payment,
  (round: Round, source: Card.Id, payWith: readonly Card.Id[]) => Step
> = {
  Freezing: (round, _source, payWith) => ({
    happenings: Array.map(payWith, (card) => Happened.Frozen({ card })),
    round: {
      ...round,
      table: updateCards(round, payWith, (card) => freezeNow(card, round.turn)),
    },
  }),
  Drawing: (round) => {
    const drawn = arriveFromPile(round, round.price, { upright: false });

    return { happenings: saidArrived(drawn.arrived), round: drawn.round };
  },
  Points: (round, source) => ({
    happenings: [Happened.Spent({ card: source, points: round.price })],
    round: { ...round, points: round.points - round.price },
  }),
  Removing: (round, _source, payWith) => ({
    happenings: Array.map(payWith, (card) => Happened.Removed({ card })),
    round: {
      ...round,
      table: Array.filter(
        round.table,
        ({ id }) => !Array.contains(payWith, id)
      ),
    },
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
  if (kind === "Points" || kind === "Drawing") {
    return Array.isReadonlyArrayEmpty(payWith);
  }

  const available = payers(round, target);

  return (
    Array.dedupe(payWith).length === round.price &&
    payWith.length === round.price &&
    Array.every(payWith, (id) => Array.contains(available, id))
  );
};

const bonus: Record<Card.Payment, number> = {
  Freezing: 0,
  Drawing: RAIN_POINTS,
  Points: 0,
  Removing: MOUTH_POINTS,
  Turning: 0,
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
  const scored = score(paid.round, phase.source, bonus[maybeKind.value]);

  return Result.succeed({
    happenings: [
      ...paid.happenings,
      Happened.Straightened({ card: move.target }),
      ...scored.happenings,
    ],
    round: settle({
      ...scored.round,
      phase: PhaseSchema.cases.Straightening.make({
        left: phase.left - 1,
        source: phase.source,
      }),
      price: round.price + 1,
      table: updateCards(paid.round, [move.target], (card) => {
        const standing = { ...card, upright: true };

        // Having paid for itself it stays frozen, but only for this turn.
        return Array.contains(move.payWith, card.id)
          ? Card.freeze(standing, { through: round.turn })
          : standing;
      }),
    }),
  });
};

const stopStraightening = (round: Round): Result.Result<Step, Refusal> =>
  isChoosing(round)
    ? Result.succeed({ happenings: [], round: stopChoosing(round) })
    : Result.fail(Refused.WrongPhase({ phase: round.phase }));

const finish = (round: Round): Step => ({
  happenings: [],
  round: { ...round, phase: PhaseSchema.cases.Finished.make({}) },
});

const startNextTurn = (round: Round): Step => {
  const amount = Math.min(1, freeSpaces(round));

  const { arrived, round: dealt } = arriveFromPile(round, amount, {
    upright: true,
  });

  const next: Round = {
    ...dealt,
    phase: PhaseSchema.cases.ChoosingFree.make({
      maybeArrived: Option.map(Array.head(arrived), ({ id }) => id),
    }),
    price: 1,
    turn: round.turn + 1,
  };

  return {
    happenings: saidArrived(arrived),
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
    isDoubling: false,
    points: round.points + eyes.length * UPRIGHT_EYE_POINTS,
    table: Array.filter(round.table, ({ isClone }) => !isClone),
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
    AddCard: () => Result.fail(Refused.WrongPhase({ phase: round.phase })),
    Aim: ({ target }) => takeAim(round, target),
    DrawCard: ({ card }) => drawCard(round, card),
    EndTurn: () => endTurn(round),
    RemoveCard: () => Result.fail(Refused.WrongPhase({ phase: round.phase })),
    StopStraightening: () => stopStraightening(round),
    Straighten: (straightening) => straighten(round, straightening),
    StraightenFree: ({ target }) => straightenFree(round, target),
    StraightenItself: ({ card }) => straightenItself(round, card),
    Turn: ({ card }) => turnCard(round, card),
  });
