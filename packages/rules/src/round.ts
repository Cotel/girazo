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

const SPIDER_POINTS = 6;

const WIND_POINTS = 6;

const TURNED_WIND_POINTS = 1;

const SPRING_POINTS = 2;

export const SPRING_RETURN_POINTS = 4;

const RAIN_POINTS = 1;

const MOUTH_POINTS = 4;

const FLOWER_BONUS = 2;

const MOUNTAIN_POINTS = 2;

const SPIRAL_POINTS = 2;

const SPIRAL_LIMIT = 8;

export const PhaseSchema = Schema.TaggedUnion({
  Aiming: { source: Card.IdSchema },
  /** `maybeArrived`: with a full table or no deck left, none arrives. */
  ChoosingFree: { maybeArrived: Schema.Option(Card.IdSchema) },
  Finished: {},
  Playing: {},
  Straightening: {
    left: Schema.Int,
    /** Cards that already paid in this activation: each one pays once. */
    paidWith: Schema.Array(Card.IdSchema),
    source: Card.IdSchema,
  },
});

export type Phase = typeof PhaseSchema.Type;

/**
 * The rules a move is played with. Saved games repeat each move with the ones
 * it was made under; every new move uses the current ones.
 */
export const EditionSchema = Schema.Literals([
  /** Flower, Moon, Mountain and Sun still scored the way they first did. */
  "BeforeScoring",
  /** Only tilted cards could be frozen, and Spider froze for the round. */
  "BeforeLocks",
  "Current",
]);

export type Edition = typeof EditionSchema.Type;

export const RoundSchema = Schema.Struct({
  /** Cards that have been on the table: it numbers the next one. */
  arrivals: Schema.Int,
  drawPile: Schema.Array(Card.KindSchema),
  edition: EditionSchema,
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
  Locked: { readonly card: Card.Id };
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
  edition: "Current",
  isDoubling: false,
  phase: PhaseSchema.cases.Playing.make({}),
  points: 0,
  price: 1,
  table: Array.map(Array.take(order, OPENING_HAND), Card.arrive),
  turn: 1,
});

export const findCard = (round: Round, id: Card.Id) =>
  Array.findFirst(round.table, (card) => card.id === id);

/** Past the last turn. Only Spider froze for so long, before it locked. */
const ROUND_END = TURNS + 2;

const isFrozenPast = ({ maybeFreeze }: Card.Card, turn: number) =>
  Option.exists(maybeFreeze, ({ through }) => through > turn);

/** Ice from an older game may last longer: more ice never shortens it. */
const freezeNow = (card: Card.Card, turn: number) =>
  isFrozenPast(card, turn) ? card : Card.freeze(card, { through: turn + 1 });

const updateCards = (
  round: Round,
  ids: readonly Card.Id[],
  update: (card: Card.Card) => Card.Card
): readonly Card.Card[] =>
  Array.map(round.table, (card) =>
    Array.contains(ids, card.id) ? update(card) : card
  );

/** Spring scores for the change of pose, independently of Cherry. */
const stand = (round: Round, id: Card.Id): Step => {
  const springs = Option.exists(
    findCard(round, id),
    ({ kind }) => kind === "Spring"
  );

  const table = updateCards(round, [id], (card) => ({
    ...card,
    upright: true,
  }));

  return {
    happenings: [
      Happened.Straightened({ card: id }),
      ...(springs
        ? [Happened.Scored({ card: id, points: SPRING_RETURN_POINTS })]
        : []),
    ],
    round: {
      ...round,
      points: round.points + (springs ? SPRING_RETURN_POINTS : 0),
      table,
    },
  };
};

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
  !card.upright && !Card.isHeld(card, round.turn);

/** How payment works right now, if a card is straightening others. */
export const payment = (round: Round) =>
  pipe(
    Option.liftPredicate(round.phase, PhaseSchema.guards.Straightening),
    Option.flatMap(({ source }) => findCard(round, source)),
    Option.flatMap((card) => Card.straightener(card.kind)),
    Option.map((straightener) => straightener.payment)
  );

const hasPaid = ({ phase }: Round, { id }: Card.Card) =>
  PhaseSchema.guards.Straightening(phase) && Array.contains(phase.paidWith, id);

/** Only a tilted card paid, unless it would already stay frozen as long. */
const couldBeFrozen = ({ turn }: Round, card: Card.Card) =>
  !card.upright && !isFrozenPast(card, turn);

export const canPay = {
  Freezing: (round: Round, card: Card.Card) =>
    round.edition === "Current"
      ? !hasPaid(round, card)
      : couldBeFrozen(round, card),
  Drawing: () => false,
  Points: () => false,
  Removing: () => true,
};

/** Whether the card being straightened can be one of those that pay for it. */
export const paysForItself = (kind: Card.Payment) => kind === "Freezing";

/** Cards that can pay for straightening `target`. */
export const payers = (round: Round, target: Card.Id): readonly Card.Id[] =>
  Option.match(payment(round), {
    onNone: () => [],
    onSome: (kind) =>
      pipe(
        round.table,
        Array.filter(
          (card) =>
            (card.id !== target || paysForItself(kind)) &&
            canPay[kind](round, card)
        ),
        Array.map((card) => card.id)
      ),
  });

export const canDraw = (round: Round, amount: number) =>
  round.drawPile.length >= amount && freeSpaces(round) >= amount;

const isAffordable = (round: Round, target: Card.Id) => {
  const affords: Record<Card.Payment, () => boolean> = {
    Freezing: () => payers(round, target).length >= round.price,
    Drawing: () => canDraw(round, round.price),
    Points: () => round.points >= round.price,
    Removing: () => payers(round, target).length >= round.price,
  };

  return Option.exists(payment(round), (kind) => affords[kind]());
};

const canAim: Record<Card.Aim, (round: Round, card: Card.Card) => boolean> = {
  Cloning: (round, { kind }) => kind !== "Butterfly" && freeSpaces(round) > 0,
  Locking: ({ edition }, { upright }) => edition === "Current" || !upright,
  Straightening: (round, card) =>
    card.kind !== "Arch" && canBeStraightened(round, card),
  Turning: ({ turn }, card) => card.upright && !Card.isFrozen(card, turn),
};

/** Possible targets for the effect of this card. */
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

/** Clones earn these points before they disappear. */
export const endBonuses = (round: Round) =>
  Array.flatMap(round.table, ({ id, kind, upright }) => {
    if (kind === "Eye" && upright) {
      return [Happened.Scored({ card: id, points: UPRIGHT_EYE_POINTS })];
    }

    return kind === "Wind" && !upright
      ? [Happened.Scored({ card: id, points: TURNED_WIND_POINTS })]
      : [];
  });

/** Frozen or locked: what Moon releases. */
export const heldCards = ({ table, turn }: Round) =>
  Array.filter(table, (card) => Card.isHeld(card, turn));

type TurningScore = (round: Round, source: Card.Id) => number;

/** Points a card gives when tilted, not counting a pending double. */
const basePoints: Record<Card.Kind, TurningScore> = {
  Arch: () => 0,
  Butterfly: () => 0,
  Cherry: () => CHERRY_POINTS,
  Cloud: () => 0,
  Eye: () => EYE_POINTS,
  Flower: ({ table }) => {
    const turned = Card.countTurned(table) + 1;

    return turned + (turned === table.length ? FLOWER_BONUS : 0);
  },
  GreenArrows: () => 0,
  Lightning: () => LIGHTNING_POINTS,
  Moon: (round) => 2 + 2 * heldCards(round).length,
  // The one being tilted is upright until now: it does not count.
  Mountain: ({ table }) =>
    1 + (table.length - Card.countTurned(table) - 1) * MOUNTAIN_POINTS,
  Mouth: () => 0,
  Rain: () => 0,
  RedArrows: () => 0,
  // With a card to lock, it scores once that card is locked.
  Spider: (round, source) =>
    Array.isReadonlyArrayEmpty(aimTargets(round, source)) ? SPIDER_POINTS : 0,
  Spiral: ({ price }) => Math.min(SPIRAL_LIMIT, price * SPIRAL_POINTS),
  Spring: () => SPRING_POINTS,
  Star: () => STAR_POINTS,
  Sun: ({ table }) => table.length,
  Wave: () => WAVE_POINTS,
  Wind: (round, source) =>
    Array.isReadonlyArrayEmpty(aimTargets(round, source)) ? WIND_POINTS : 0,
};

/** Points a card would give if tilted now, counting the table as it is. */
export const pointsForTurning = (round: Round, { id, kind }: Card.Card) =>
  basePoints[kind](round, id) * (round.isDoubling ? 2 : 1);

const isChoosing = ({ phase }: Round) =>
  PhaseSchema.isAnyOf(["Aiming", "Straightening"])(phase);

export const requiresAim = (round: Round) =>
  PhaseSchema.guards.Aiming(round.phase) &&
  Option.exists(
    findCard(round, round.phase.source),
    ({ kind }) => kind === "Wind"
  ) &&
  Array.isReadonlyArrayNonEmpty(targets(round));

/** Straightens or aims at no more cards. */
export const stopChoosing = (round: Round): Round =>
  isChoosing(round) && !requiresAim(round)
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
      Straightening.make({ left: reach, paidWith: [], source: id })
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

const publishedPoints: Record<Card.Kind, TurningScore> = {
  ...basePoints,
  Flower: ({ table }) => Card.countTurned(table) + 1,
  Moon: freeSpaces,
  Mountain: ({ table }) =>
    (table.length - Card.countTurned(table) - 1) * MOUNTAIN_POINTS,
  Sun: ({ drawPile }) => Math.max(0, 8 - drawPile.length),
};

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

      const isFirst = round.edition === "BeforeScoring";
      const values = isFirst ? publishedPoints : basePoints;
      const scored = score(round, id, values[card.kind](round, id));
      const releases = card.kind === "Moon" && !isFirst;

      const table = releases
        ? Array.map(round.table, Card.release)
        : round.table;

      const turned: Round = {
        ...scored.round,
        isDoubling: card.kind === "Cherry" || scored.round.isDoubling,
        phase: phaseAfterTurning(card),
        table: updateCards({ ...round, table }, [id], (current) => {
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
      const standing = stand(paid.round, id);
      const scored = score(standing.round, id, WAVE_RETURN_POINTS);

      return {
        happenings: [
          ...paid.happenings,
          ...standing.happenings,
          ...scored.happenings,
        ],
        round: scored.round,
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
  Locking: (round, { source, target: { id } }) => {
    const scored = score(round, source, SPIDER_POINTS);
    const locks = round.edition === "Current";

    const held = locks
      ? Happened.Locked({ card: id })
      : Happened.Frozen({ card: id });

    return {
      happenings: [held, ...scored.happenings],
      round: {
        ...scored.round,
        table: updateCards(round, [id], (card) =>
          locks ? Card.lock(card) : Card.freeze(card, { through: ROUND_END })
        ),
      },
    };
  },
  Straightening: (round, { target: { id } }) => stand(round, id),
  Turning: (round, { source, target: { id } }) => {
    const scored = score(round, source, WIND_POINTS);

    return {
      happenings: [Happened.Turned({ card: id }), ...scored.happenings],
      round: {
        ...scored.round,
        table: updateCards(round, [id], (card) => ({
          ...card,
          upright: false,
        })),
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

  return Result.succeed(
    stand({ ...round, phase: PhaseSchema.cases.Playing.make({}) }, target)
  );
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
  const standing = stand(paid.round, move.target);

  // It used to stay frozen for one turn less when it paid for itself.
  const thawsSooner =
    round.edition !== "Current" && Array.contains(move.payWith, move.target);

  const table = thawsSooner
    ? updateCards(standing.round, [move.target], (card) =>
        Card.freeze(card, { through: round.turn })
      )
    : standing.round.table;

  const scored = score(
    { ...standing.round, table },
    phase.source,
    bonus[maybeKind.value]
  );

  return Result.succeed({
    happenings: [
      ...paid.happenings,
      ...standing.happenings,
      ...scored.happenings,
    ],
    round: settle({
      ...scored.round,
      phase: PhaseSchema.cases.Straightening.make({
        left: phase.left - 1,
        paidWith: [...phase.paidWith, ...move.payWith],
        source: phase.source,
      }),
      price: round.price + 1,
    }),
  });
};

const stopStraightening = (round: Round): Result.Result<Step, Refusal> =>
  isChoosing(round) && !requiresAim(round)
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

  const bonuses = endBonuses(round);

  const scored: Round = {
    ...round,
    isDoubling: false,
    points: Array.reduce(
      bonuses,
      round.points,
      (sum, { points }) => sum + points
    ),
    table: Array.filter(round.table, ({ isClone }) => !isClone),
  };

  const { happenings, round: next } =
    round.turn === TURNS ? finish(scored) : startNextTurn(scored);

  return Result.succeed({
    happenings: [...bonuses, ...happenings],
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
