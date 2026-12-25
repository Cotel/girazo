import { Array, Data, Option, pipe, Predicate, Result, Schema } from "effect";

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

const LIGHTNING_POINTS = 3;

/** For each card already tilted this turn, however many times it was. */
const FOLLOWED_CARD_POINTS = 1;

/** What Lightning scored while it froze itself. */
const OLD_LIGHTNING_POINTS = 7;

const TURNED_CHERRY_POINTS = 2;

/** Without a limit, Bow, Flame and Cherry would keep a turn going for ever. */
const HIGHEST_MULTIPLIER = 4;

/** What Cherry used to score as soon as it was tilted. */
const OLD_CHERRY_POINTS = 2;

const SPIDER_POINTS = 6;

const WIND_POINTS = 6;

const TURNED_WIND_POINTS = 1;

const SPRING_POINTS = 2;

export const SPRING_RETURN_POINTS = 4;

export const TOP_POINTS = 2;

/** Upright cards that count for Top, at most. */
const TOP_COUNT = 3;

const SCALES_POINTS = 3;

const BALANCED_SCALES_POINTS = 7;

/** Scales weigh even at this price. */
const EVEN_PRICE = 2;

const TRIDENT_POINTS = 3;

const TURNED_TRIDENT_POINTS = 5;

/** Trident has three prongs: it scores if the turn ends at this price. */
export const TRIDENT_PRICE = 3;

/** Paying this much, Key opens the larger prize. */
const KEY_PRICE = 3;

const KEY_POINTS = 2;

const LARGE_KEY_POINTS = 5;

const SPARK_POINTS = 2;

const HERON_POINTS = 4;

/** Heron scores this once if it ends upright and is not the only one. */
const HERON_COMPANY_POINTS = 5;

const BELL_POINTS = 3;

const LANTERN_POINTS = 4;

const YOYO_POINTS = 2;

const IGLOO_POINTS = 3;

/** For each other card that freezes, if it was free. */
const IGLOO_ICE_POINTS = 4;

const BROOM_POINTS = 7;

const RAIN_POINTS = 1;

const CLOUD_POINTS = 1;

/** Cards that Rain and Bubble put on the table, if there are any and they fit. */
const POURED = 2;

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
 * it was made under; a new move uses those its game was dealt with.
 */
const editions = [
  /** Flower, Moon, Mountain and Sun still scored the way they first did. */
  "BeforeScoring",
  /** Only tilted cards could be frozen, and Spider froze for the round. */
  "BeforeLocks",
  /**
   * Rain straightened a card, Mouth removed one more, Cloud never tilted and
   * Cherry scored when tilted, without piling up.
   */
  "BeforeBubble",
  /**
   * Spider locked a card for the round, and Lightning scored 7 and froze
   * itself. The games dealt then, before the passive cards, are played like
   * this to the end.
   */
  "WithLocks",
  /**
   * Everything scored at once, in time to pay for the next card. What Spring
   * and Top score on standing up was neither doubled by Cherry nor spent it,
   * and Top counted before Yoyo had followed it. Heron scored nothing extra
   * for company.
   */
  "BeforeReturns",
  /** Top counted the other upright cards, but not itself. */
  "BeforeTopItself",
  "Current",
] as const;

export const EditionSchema = Schema.Literals(editions);

export type Edition = typeof EditionSchema.Type;

/** What happened in a move, for the screen to tell. */
export const HappeningSchema = Schema.TaggedUnion({
  Arrived: { card: Card.IdSchema },
  Frozen: { card: Card.IdSchema },
  Locked: { card: Card.IdSchema },
  Cloned: { card: Card.IdSchema, from: Card.IdSchema },
  /**
   * What a card scores for what happened to others, all of it together.
   * `times`: how many happenings it scored for.
   */
  Reacted: {
    card: Card.IdSchema,
    kind: Card.WatcherSchema,
    points: Schema.Int,
    times: Schema.Int,
  },
  /** Yoyo, straightened behind another card. */
  Rebounded: { card: Card.IdSchema },
  Removed: { card: Card.IdSchema },
  Scored: { card: Card.IdSchema, points: Schema.Int },
  Spent: { card: Card.IdSchema, points: Schema.Int },
  Straightened: { card: Card.IdSchema },
  Turned: { card: Card.IdSchema },
});

export type Happening = typeof HappeningSchema.Type;

export const Happened = Data.taggedEnum<Happening>();

/** An activation that has not scored yet, because it still has cards to move. */
const ActivationSchema = Schema.Struct({
  /** What it has done so far. Its points are still without Cherry. */
  happenings: Schema.Array(HappeningSchema),
  /** The cards as it found them. */
  table: Schema.Array(Card.CardSchema),
});

type Activation = typeof ActivationSchema.Type;

export const RoundSchema = Schema.Struct({
  /** Cards that have been on the table: it numbers the next one. */
  arrivals: Schema.Int,
  drawPile: Schema.Array(Card.KindSchema),
  edition: EditionSchema,
  /** Only while cards are being chosen. */
  maybeActivation: Schema.Option(ActivationSchema),
  /** Cherry: how many times the next activation that scores counts. */
  multiplier: Schema.Int,
  phase: PhaseSchema,
  points: Schema.Int,
  price: Schema.Int,
  table: Schema.Array(Card.CardSchema),
  turn: Schema.Int,
  /**
   * The cards tilted this turn, for Lightning. Each one is there once, however
   * many times it was tilted, and stays after leaving the table.
   */
  turnedCards: Schema.Array(Card.IdSchema),
});

export type Round = typeof RoundSchema.Type;

/** Whether a move is played with the rules of that edition or older ones. */
const isFrom = ({ edition }: Pick<Round, "edition">, reference: Edition) =>
  editions.indexOf(edition) <= editions.indexOf(reference);

/** Whether Spider locks, Lightning freezes itself and Moon removes both. */
export const hasLocks = (round: Pick<Round, "edition">) =>
  isFrom(round, "WithLocks");

/**
 * Whether an activation scores once every card has moved, all of it together
 * and with the same Cherry.
 */
export const scoresAtEnd = (round: Pick<Round, "edition">) =>
  !isFrom(round, "BeforeReturns");

/** Whether Top is one of the upright cards it scores for on standing up. */
export const topCountsItself = (round: Pick<Round, "edition">) =>
  !isFrom(round, "BeforeTopItself");

/** What Heron adds, once, for ending the turn upright beside another one. */
export const companyPoints = (round: Pick<Round, "edition">) =>
  isFrom(round, "BeforeReturns") ? 0 : HERON_COMPANY_POINTS;

/** What a card does to another one: Spider used to lock it. */
export const aimOf = (
  round: Pick<Round, "edition">,
  kind: Card.Kind
): Option.Option<Card.Aim> =>
  kind === "Spider" && hasLocks(round)
    ? Option.some("Locking")
    : Card.aim(kind);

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

export const deal = (
  order: readonly Card.Kind[],
  edition: Edition = "Current"
): Round => ({
  arrivals: Math.min(order.length, OPENING_HAND),
  drawPile: Array.drop(order, OPENING_HAND),
  edition,
  maybeActivation: Option.none(),
  multiplier: 1,
  phase: PhaseSchema.cases.Playing.make({}),
  points: 0,
  price: 1,
  table: Array.map(Array.take(order, OPENING_HAND), Card.arrive),
  turn: 1,
  turnedCards: [],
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

const uprightBesides = ({ table }: Round, id: Card.Id) =>
  Array.filter(table, (card) => card.upright && card.id !== id);

export const scoresOnReturn = (kind: Card.Kind) =>
  kind === "Spring" || kind === "Top";

/** The cards Top scores for on standing up. */
export const countedByTop = (
  round: Round,
  top: Card.Id
): readonly Card.Id[] => {
  const others = Array.map(uprightBesides(round, top), ({ id }) => id);

  return Array.take(
    topCountsItself(round) ? [top, ...others] : others,
    TOP_COUNT
  );
};

/** What a card scores when it is straightened, whatever does it. */
export const returnPoints = (round: Round, { id, kind }: Card.Card) => {
  if (kind === "Spring") {
    return SPRING_RETURN_POINTS;
  }

  return kind === "Top" ? countedByTop(round, id).length * TOP_POINTS : 0;
};

/**
 * Adds the points of a card, as many times as Cherry was waiting for. When the
 * activation scores at the end, it only says what has to be added then.
 */
const score = (round: Round, card: Card.Id, points: number): Step => {
  if (points <= 0) {
    return { happenings: [], round };
  }

  if (scoresAtEnd(round)) {
    return { happenings: [Happened.Scored({ card, points })], round };
  }

  const gained = points * round.multiplier;

  return {
    happenings: [Happened.Scored({ card, points: gained })],
    round: { ...round, multiplier: 1, points: round.points + gained },
  };
};

export const canBeStraightened = (round: Round, card: Card.Card) =>
  !card.upright && !Card.isHeld(card, round.turn);

/** Yoyo follows any other card up, unless something holds it down. */
export const rebounds = (round: Round, card: Card.Card) =>
  card.kind === "Yoyo" && canBeStraightened(round, card);

/**
 * One Yoyo standing up behind a card finds every other Yoyo already up, so a
 * single pass is enough.
 */
const rebound = ({ happenings, round }: Step): Step => {
  const followers = Array.some(happenings, Happened.$is("Straightened"))
    ? Array.filter(round.table, (card) => rebounds(round, card))
    : [];

  const ids = Array.map(followers, ({ id }) => id);

  return {
    happenings: [
      ...happenings,
      ...Array.map(ids, (card) => Happened.Rebounded({ card })),
    ],
    round: {
      ...round,
      table: updateCards(round, ids, (card) => ({ ...card, upright: true })),
    },
  };
};

/** What standing up scores, when it was apart from Cherry and ahead of Yoyo. */
const scoreOldReturn = (round: Round, id: Card.Id): Step => {
  const points = Option.match(findCard(round, id), {
    onNone: () => 0,
    onSome: (card) => returnPoints(round, card),
  });

  return {
    happenings: points > 0 ? [Happened.Scored({ card: id, points })] : [],
    round: { ...round, points: round.points + points },
  };
};

const stand = (round: Round, id: Card.Id): Step => {
  const risen: Round = {
    ...round,
    table: updateCards(round, [id], (card) => ({ ...card, upright: true })),
  };

  const scored: Step = scoresAtEnd(round)
    ? { happenings: [], round: risen }
    : scoreOldReturn(risen, id);

  return {
    happenings: [Happened.Straightened({ card: id }), ...scored.happenings],
    round: scored.round,
  };
};

interface Arrival {
  readonly arrived: readonly Card.Card[];
  readonly round: Round;
}

const arriveFromPile = (
  round: Round,
  amount: number,
  pose: Pick<Card.Card, "upright"> & Partial<Pick<Card.Card, "isEphemeral">>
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

/** Rain used to pay for straightening with cards from the deck. */
type Payment = Card.Payment | "Drawing";

const oldRain = { payment: "Drawing", reach: 1 } as const;

const straightenerOf = (
  round: Round,
  kind: Card.Kind
): Option.Option<{ readonly payment: Payment; readonly reach: number }> =>
  kind === "Rain" && isFrom(round, "BeforeBubble")
    ? Option.some(oldRain)
    : Card.straightener(kind);

/** How payment works right now, if a card is straightening others. */
export const payment = (round: Round) =>
  pipe(
    Option.liftPredicate(round.phase, PhaseSchema.guards.Straightening),
    Option.flatMap(({ source }) => findCard(round, source)),
    Option.flatMap(({ kind }) => straightenerOf(round, kind)),
    Option.map((straightener) => straightener.payment)
  );

/** What straightening one card costs at a price: Mouth asks for one less. */
export const costAt = (kind: Payment, price: number) =>
  kind === "Removing" ? Math.max(1, price - 1) : price;

export const costNow = (round: Round, kind: Payment) =>
  isFrom(round, "BeforeBubble") ? round.price : costAt(kind, round.price);

const hasPaid = ({ phase }: Round, { id }: Card.Card) =>
  PhaseSchema.guards.Straightening(phase) && Array.contains(phase.paidWith, id);

/** Only a tilted card paid, unless it would already stay frozen as long. */
const couldBeFrozen = ({ turn }: Round, card: Card.Card) =>
  !card.upright && !isFrozenPast(card, turn);

export const canPay = {
  Freezing: (round: Round, card: Card.Card) =>
    isFrom(round, "BeforeLocks")
      ? couldBeFrozen(round, card)
      : !hasPaid(round, card),
  Drawing: () => false,
  Points: () => false,
  Removing: () => true,
};

/** Whether the card being straightened can be one of those that pay for it. */
export const paysForItself = (kind: Payment) => kind === "Freezing";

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
  const affords: Record<Payment, () => boolean> = {
    Freezing: () => payers(round, target).length >= round.price,
    Drawing: () => canDraw(round, round.price),
    Points: () => round.points >= round.price,
    Removing: () => payers(round, target).length >= costNow(round, "Removing"),
  };

  return Option.exists(payment(round), (kind) => affords[kind]());
};

const canAim: Record<Card.Aim, (round: Round, card: Card.Card) => boolean> = {
  Chilling: () => true,
  Cloning: (round, { kind }) => kind !== "Butterfly" && freeSpaces(round) > 0,
  Locking: (round, { upright }) => !isFrom(round, "BeforeLocks") || !upright,
  Straightening: (round, card) =>
    card.kind !== "Arch" && canBeStraightened(round, card),
  Sweeping: (_round, { upright }) => !upright,
  Turning: ({ turn }, card) => card.upright && !Card.isFrozen(card, turn),
};

/** Possible targets for the effect of this card. */
export const aimTargets = (round: Round, source: Card.Id): readonly Card.Id[] =>
  pipe(
    findCard(round, source),
    Option.flatMap(({ kind }) => aimOf(round, kind)),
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

type EndBonus = (round: Round, card: Card.Card) => number;

const endPoints: Partial<Record<Card.Kind, EndBonus>> = {
  Cherry: (round, { upright }) =>
    upright || isFrom(round, "BeforeBubble") ? 0 : TURNED_CHERRY_POINTS,
  Eye: (_round, { upright }) => (upright ? UPRIGHT_EYE_POINTS : 0),
  Heron: (round, { id, upright }) => {
    const company = upright ? uprightBesides(round, id).length : 0;

    return company > 0 ? company + companyPoints(round) : 0;
  },
  Trident: ({ price }, { upright }) =>
    !upright && price === TRIDENT_PRICE ? TURNED_TRIDENT_POINTS : 0,
  Wind: (_round, { upright }) => (upright ? 0 : TURNED_WIND_POINTS),
};

/** Ephemeral cards earn these points, and count for them, before they go. */
export const endBonuses = (round: Round) =>
  pipe(
    round.table,
    Array.map((card) =>
      Happened.Scored({
        card: card.id,
        points: endPoints[card.kind]?.(round, card) ?? 0,
      })
    ),
    Array.filter(({ points }) => points > 0)
  );

/** Frozen, or locked in the games with locks: what Moon releases. */
export const heldCards = ({ table, turn }: Round) =>
  Array.filter(table, (card) => Card.isHeld(card, turn));

const hasEphemerals = ({ table }: Round) =>
  Array.some(table, ({ isEphemeral }) => isEphemeral);

type TurningScore = (round: Round, source: Card.Id) => number;

/** Points a card gives when tilted, not counting what Cherry multiplies. */
const basePoints: Record<Card.Kind, TurningScore> = {
  Arch: () => 0,
  Bell: () => BELL_POINTS,
  Broom: () => 0,
  Bubble: () => 0,
  Butterfly: () => 0,
  Cherry: () => 0,
  Cloud: () => CLOUD_POINTS,
  Eye: () => EYE_POINTS,
  Flower: ({ table }) => {
    const turned = Card.countTurned(table) + 1;

    return turned + (turned === table.length ? FLOWER_BONUS : 0);
  },
  GreenArrows: () => 0,
  Heron: () => HERON_POINTS,
  Igloo: () => IGLOO_POINTS,
  Key: () => 0,
  Lantern: () => LANTERN_POINTS,
  // Used again, it finds itself among them.
  Lightning: ({ turnedCards }) =>
    LIGHTNING_POINTS + turnedCards.length * FOLLOWED_CARD_POINTS,
  Moon: (round) => 2 + 2 * heldCards(round).length,
  // The one being tilted is upright until now: it does not count.
  Mountain: ({ table }) =>
    1 + (table.length - Card.countTurned(table) - 1) * MOUNTAIN_POINTS,
  Mouth: () => 0,
  Rain: () => RAIN_POINTS,
  RedArrows: () => 0,
  Scales: ({ price }) =>
    price === EVEN_PRICE ? BALANCED_SCALES_POINTS : SCALES_POINTS,
  // The Star it is about to put down does not count against it.
  Spark: (round) => (hasEphemerals(round) ? 0 : SPARK_POINTS),
  // With a card to freeze, it scores once that card is frozen.
  Spider: (round, source) =>
    Array.isReadonlyArrayEmpty(aimTargets(round, source)) ? SPIDER_POINTS : 0,
  Spiral: ({ price }) => Math.min(SPIRAL_LIMIT, price * SPIRAL_POINTS),
  Spring: () => SPRING_POINTS,
  Star: () => STAR_POINTS,
  Sun: ({ table }) => table.length,
  Top: () => TOP_POINTS,
  Trident: () => TRIDENT_POINTS,
  Wave: () => WAVE_POINTS,
  Wind: (round, source) =>
    Array.isReadonlyArrayEmpty(aimTargets(round, source)) ? WIND_POINTS : 0,
  Yoyo: () => YOYO_POINTS,
};

/** What the next score will count once another Cherry is tilted. */
export const multiplierAfterCherry = ({ multiplier }: Round) =>
  Math.min(HIGHEST_MULTIPLIER, multiplier * 2);

const isChoosing = ({ phase }: Round) =>
  PhaseSchema.isAnyOf(["Aiming", "Straightening"])(phase);

export const requiresAim = (round: Round) =>
  PhaseSchema.guards.Aiming(round.phase) &&
  Option.exists(
    findCard(round, round.phase.source),
    ({ kind }) => kind === "Wind"
  ) &&
  Array.isReadonlyArrayNonEmpty(targets(round));

const closeChoice = (round: Round): Round =>
  isChoosing(round) && !requiresAim(round)
    ? { ...round, phase: PhaseSchema.cases.Playing.make({}) }
    : round;

const settle = (round: Round): Round => {
  const isSpent =
    PhaseSchema.guards.Straightening(round.phase) && round.phase.left === 0;

  return isSpent || Array.isReadonlyArrayEmpty(targets(round))
    ? closeChoice(round)
    : round;
};

const phaseAfterTurning = (round: Round, { id, kind }: Card.Card): Phase => {
  const { Aiming, Playing, Straightening } = PhaseSchema.cases;

  return pipe(
    straightenerOf(round, kind),
    Option.map(({ reach }): Phase =>
      Straightening.make({ left: reach, paidWith: [], source: id })
    ),
    Option.orElse(() =>
      Option.map(aimOf(round, kind), (): Phase => Aiming.make({ source: id }))
    ),
    Option.getOrElse((): Phase => Playing.make({}))
  );
};

const canTakeEffect: Partial<Record<Card.Kind, (round: Round) => boolean>> = {
  // It would be lost for nothing. Its own place is always free for another.
  Bubble: ({ drawPile }) => Array.isReadonlyArrayNonEmpty(drawPile),
  // It used to only pay and put a card down.
  Cloud: (round) => !isFrom(round, "BeforeBubble"),
  Spark: (round) => freeSpaces(round) > 0,
};

export const canBeTurned = (round: Round, card: Card.Card) =>
  card.upright &&
  !Card.isHeldUpright(card, round.turn) &&
  (canTakeEffect[card.kind]?.(round) ?? true);

const pointsWithLocks: Record<Card.Kind, TurningScore> = {
  ...basePoints,
  Lightning: () => OLD_LIGHTNING_POINTS,
};

const pointsBeforeBubble: Record<Card.Kind, TurningScore> = {
  ...pointsWithLocks,
  Cherry: () => OLD_CHERRY_POINTS,
  Rain: () => 0,
};

const publishedPoints: Record<Card.Kind, TurningScore> = {
  ...pointsBeforeBubble,
  Flower: ({ table }) => Card.countTurned(table) + 1,
  Moon: freeSpaces,
  Mountain: ({ table }) =>
    (table.length - Card.countTurned(table) - 1) * MOUNTAIN_POINTS,
  Sun: ({ drawPile }) => Math.max(0, 8 - drawPile.length),
};

const pointsIn: Record<Edition, Record<Card.Kind, TurningScore>> = {
  BeforeBubble: pointsBeforeBubble,
  BeforeLocks: pointsBeforeBubble,
  BeforeReturns: basePoints,
  BeforeScoring: publishedPoints,
  BeforeTopItself: basePoints,
  Current: basePoints,
  WithLocks: pointsWithLocks,
};

/** Points a card would give if tilted now, counting the table as it is. */
export const pointsForTurning = (round: Round, { id, kind }: Card.Card) =>
  pointsIn[round.edition][kind](round, id) * round.multiplier;

/** What a card does to the table as soon as it is tilted. */
type Consequence = (round: Round, source: Card.Id) => Step;

const createStar: Consequence = (round, source) => {
  const star: Card.Card = {
    ...Card.arrive("Star", round.arrivals),
    isEphemeral: true,
  };

  return {
    happenings: [Happened.Cloned({ card: star.id, from: source })],
    round: {
      ...round,
      arrivals: round.arrivals + 1,
      table: [...round.table, star],
    },
  };
};

const roomToPour = (round: Round) =>
  Math.min(POURED, freeSpaces(round), round.drawPile.length);

/** Cards that tilting this one would bring from the deck right now. */
export const pouredBy = (round: Round, { id, kind }: Card.Card) => {
  if (kind === "Rain") {
    return roomToPour(round);
  }

  return kind === "Bubble"
    ? roomToPour({
        ...round,
        table: Array.filter(round.table, (card) => card.id !== id),
      })
    : 0;
};

const pour: Consequence = (round) => {
  const poured = arriveFromPile(round, roomToPour(round), { upright: false });

  return { happenings: saidArrived(poured.arrived), round: poured.round };
};

/** It leaves before the others arrive, so its place is one of theirs. */
const burst: Consequence = (round, source) => {
  const without = {
    ...round,
    table: Array.filter(round.table, ({ id }) => id !== source),
  };

  const { arrived, round: after } = arriveFromPile(
    without,
    roomToPour(without),
    { isEphemeral: true, upright: true }
  );

  return {
    happenings: [Happened.Removed({ card: source }), ...saidArrived(arrived)],
    round: after,
  };
};

const consequences: Partial<Record<Card.Kind, Consequence>> = {
  Bubble: burst,
  Rain: pour,
  Spark: createStar,
};

const noConsequence: Consequence = (round) => ({ happenings: [], round });

const consequenceOf = (round: Round, kind: Card.Kind) =>
  kind === "Rain" && isFrom(round, "BeforeBubble")
    ? noConsequence
    : (consequences[kind] ?? noConsequence);

const turnCard = (round: Round, id: Card.Id): Result.Result<Step, Refusal> => {
  if (!PhaseSchema.guards.Playing(round.phase)) {
    return Result.fail(Refused.WrongPhase({ phase: round.phase }));
  }

  return pipe(
    findCard(round, id),
    Option.filter((card) => canBeTurned(round, card)),
    Result.fromOption(() => Refused.CannotTurn({ card: id })),
    Result.map((card) => {
      const freezesItself = card.kind === "Lightning" && hasLocks(round);

      const points = pointsIn[round.edition][card.kind](round, id);
      const scored = score(round, id, points);
      const releases = card.kind === "Moon" && !isFrom(round, "BeforeScoring");

      const table = releases
        ? Array.map(round.table, Card.release)
        : round.table;

      const turned: Round = {
        ...scored.round,
        multiplier:
          card.kind === "Cherry"
            ? multiplierAfterCherry(scored.round)
            : scored.round.multiplier,
        phase: phaseAfterTurning(round, card),
        table: updateCards({ ...round, table }, [id], (current) => {
          const flat = { ...current, upright: false };

          return freezesItself ? freezeNow(flat, round.turn) : flat;
        }),
      };

      const followed = consequenceOf(round, card.kind)(turned, id);

      return {
        happenings: [
          Happened.Turned({ card: id }),
          ...(freezesItself ? [Happened.Frozen({ card: id })] : []),
          ...scored.happenings,
          ...followed.happenings,
        ],
        round: followed.round,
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
  Chilling: (round, { source, target: { id } }) => {
    const scored = score(round, source, SPIDER_POINTS);

    return {
      happenings: [Happened.Frozen({ card: id }), ...scored.happenings],
      round: {
        ...scored.round,
        table: updateCards(round, [id], (card) => freezeNow(card, round.turn)),
      },
    };
  },
  Cloning: (round, { source, target }) => {
    const clone: Card.Card = {
      ...Card.arrive(target.kind, round.arrivals),
      isEphemeral: true,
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
    const locks = !isFrom(round, "BeforeLocks");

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
  Sweeping: (round, { source, target }) => {
    const scored = score(round, source, BROOM_POINTS);

    return {
      happenings: [Happened.Removed({ card: target.id }), ...scored.happenings],
      round: {
        ...scored.round,
        table: Array.filter(round.table, ({ id }) => id !== target.id),
      },
    };
  },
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
    const aim = yield* aimOf(round, kind);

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
  Payment,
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
  kind: Payment,
  { payWith, target }: { payWith: readonly Card.Id[]; target: Card.Id }
) => {
  if (kind === "Points" || kind === "Drawing") {
    return Array.isReadonlyArrayEmpty(payWith);
  }

  const available = payers(round, target);
  const cost = costNow(round, kind);

  return (
    Array.dedupe(payWith).length === cost &&
    payWith.length === cost &&
    Array.every(payWith, (id) => Array.contains(available, id))
  );
};

/** What a card scores for each one it straightens, at the price just paid. */
const prizes: Partial<Record<Card.Kind, (price: number) => number>> = {
  Key: (price) => (price >= KEY_PRICE ? LARGE_KEY_POINTS : KEY_POINTS),
  Mouth: () => MOUTH_POINTS,
  Rain: () => RAIN_POINTS,
};

export const prizeAt = (kind: Card.Kind, price: number) =>
  prizes[kind]?.(price) ?? 0;

const prizeOf = (round: Round, source: Card.Id) =>
  Option.match(findCard(round, source), {
    onNone: () => 0,
    onSome: ({ kind }) => prizeAt(kind, round.price),
  });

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
    isFrom(round, "BeforeLocks") && Array.contains(move.payWith, move.target);

  const table = thawsSooner
    ? updateCards(standing.round, [move.target], (card) =>
        Card.freeze(card, { through: round.turn })
      )
    : standing.round.table;

  const scored = score(
    { ...standing.round, table },
    phase.source,
    prizeOf(round, phase.source)
  );

  return Result.succeed({
    happenings: [
      ...paid.happenings,
      ...standing.happenings,
      ...scored.happenings,
    ],
    round: {
      ...scored.round,
      phase: PhaseSchema.cases.Straightening.make({
        left: phase.left - 1,
        paidWith: [...phase.paidWith, ...move.payWith],
        source: phase.source,
      }),
      price: round.price + 1,
    },
  });
};

const stopStraightening = (round: Round): Result.Result<Step, Refusal> =>
  isChoosing(round) && !requiresAim(round)
    ? Result.succeed({ happenings: [], round: closeChoice(round) })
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
    multiplier: 1,
    points: round.points + sumOf(bonuses),
    table: Array.filter(round.table, ({ isEphemeral }) => !isEphemeral),
    turnedCards: [],
  };

  const { happenings, round: next } =
    round.turn === TURNS ? finish(scored) : startNextTurn(scored);

  return Result.succeed({
    happenings: [...bonuses, ...happenings],
    round: next,
  });
};

const sumOf = (scores: readonly { readonly points: number }[]) =>
  Array.reduce(scores, 0, (sum, { points }) => sum + points);

const isStraightening = Predicate.or(
  Happened.$is("Straightened"),
  Happened.$is("Rebounded")
);

interface Watch {
  readonly points: number;
  /** `before` is the table as the move found it. */
  readonly sees: (before: Round, happening: Happening) => boolean;
  readonly worksTilted: boolean;
}

const watches: Record<Card.Watcher, Watch> = {
  Bell: {
    points: 1,
    sees: (_before, happening) => isStraightening(happening),
    worksTilted: true,
  },
  // The ice may go to a card that is already frozen: that is no news.
  Igloo: {
    points: IGLOO_ICE_POINTS,
    sees: (before, happening) =>
      Happened.$is("Frozen")(happening) &&
      Option.exists(
        findCard(before, happening.card),
        (card) => !Card.isFrozen(card, before.turn)
      ),
    worksTilted: true,
  },
  Lantern: {
    points: 1,
    sees: (_before, happening) => Happened.$is("Turned")(happening),
    worksTilted: false,
  },
};

/** What a card scores for what others went through, if it scores at all. */
const reaction = (
  before: Round,
  { happenings }: Step,
  { id, kind, upright }: Card.Card
) =>
  pipe(
    Option.liftPredicate(kind, Card.isWatcher),
    Option.filter((watcher) => upright || watches[watcher].worksTilted),
    Option.map((watcher) => {
      const { points, sees } = watches[watcher];

      const seen = Array.filter(
        happenings,
        (happening) => happening.card !== id && sees(before, happening)
      );

      return Happened.Reacted({
        card: id,
        kind: watcher,
        points: points * seen.length,
        times: seen.length,
      });
    }),
    Option.filter(({ times }) => times > 0)
  );

/** What the other cards score for a move. Cherry has no part in it. */
const reactionsOf = (before: Round, step: Step) =>
  pipe(
    step.round.table,
    // What the move itself brought was not there to see it.
    Array.filter(({ id }) => Option.isSome(findCard(before, id))),
    Array.map((card) => reaction(before, step, card)),
    Array.getSomes
  );

const playAlone = (
  round: Round,
  move: Move.Move
): Result.Result<Step, Refusal> =>
  Move.MoveSchema.match(move, {
    AddCard: () => Result.fail(Refused.WrongPhase({ phase: round.phase })),
    Aim: ({ target }) => takeAim(round, target),
    DrawCard: ({ card }) => drawCard(round, card),
    EndTurn: () => endTurn(round),
    RemoveCard: () => Result.fail(Refused.WrongPhase({ phase: round.phase })),
    RenewOffer: () => Result.fail(Refused.WrongPhase({ phase: round.phase })),
    SkipCard: () => Result.fail(Refused.WrongPhase({ phase: round.phase })),
    StopStraightening: () => stopStraightening(round),
    Straighten: (straightening) => straighten(round, straightening),
    StraightenFree: ({ target }) => straightenFree(round, target),
    StraightenItself: ({ card }) => straightenItself(round, card),
    Turn: ({ card }) => turnCard(round, card),
  });

const isTurning = Happened.$is("Turned");

/** Adds the cards a move has tilted to those of the turn. */
const rememberTurned = ({ happenings, round }: Step): Round => ({
  ...round,
  turnedCards: Array.union(
    round.turnedCards,
    Array.map(Array.filter(happenings, isTurning), ({ card }) => card)
  ),
});

const isScored = Happened.$is("Scored");

/** What standing up scores, with every card where the activation leaves it. */
const returnsOf = ({ happenings, round }: Step) =>
  pipe(
    happenings,
    Array.filter(Happened.$is("Straightened")),
    Array.map(({ card }) => findCard(round, card)),
    Array.getSomes,
    Array.map((card) =>
      Happened.Scored({ card: card.id, points: returnPoints(round, card) })
    ),
    Array.filter(({ points }) => points > 0)
  );

/**
 * Scores a whole activation at once: Cherry counts for all its points, so it
 * makes no difference which card was straightened first.
 */
const collect = ({ happenings, table }: Activation, round: Round): Step => {
  const scores = pipe(
    [
      ...returnsOf({ happenings, round }),
      ...Array.filter(happenings, isScored),
    ],
    Array.map(({ card, points }) =>
      Happened.Scored({ card, points: points * round.multiplier })
    )
  );

  const reactions = reactionsOf({ ...round, table }, { happenings, round });

  return {
    happenings: [...scores, ...reactions],
    round: {
      ...round,
      maybeActivation: Option.none(),
      multiplier: Array.isReadonlyArrayEmpty(scores) ? round.multiplier : 1,
      points: round.points + sumOf(scores) + sumOf(reactions),
    },
  };
};

/** Every card moves first, and the points wait until no more can be chosen. */
const scoreLast = (before: Round, step: Step): Step => {
  const moved = rebound(step);

  const known = Option.getOrElse(before.maybeActivation, (): Activation => ({
    happenings: [],
    table: before.table,
  }));

  const activation: Activation = {
    ...known,
    happenings: [...known.happenings, ...moved.happenings],
  };

  const round = settle(rememberTurned(moved));

  const { happenings, round: after } = isChoosing(round)
    ? {
        happenings: [],
        round: { ...round, maybeActivation: Option.some(activation) },
      }
    : collect(activation, round);

  return {
    happenings: [
      ...Array.filter(moved.happenings, Predicate.not(isScored)),
      ...happenings,
    ],
    round: after,
  };
};

/** Every card scores at once, in time to pay for the next one. */
const scoreAtOnce = (before: Round, step: Step): Step => {
  const moved = rebound(step);
  const reactions = reactionsOf(before, moved);

  const scored: Step = {
    happenings: [...moved.happenings, ...reactions],
    round: { ...moved.round, points: moved.round.points + sumOf(reactions) },
  };

  return { ...scored, round: settle(rememberTurned(scored)) };
};

/** Straightens or aims at no more cards, and scores what was waiting for it. */
export const stopChoosing = (round: Round): Round => {
  const closed = closeChoice(round);

  return pipe(
    closed.maybeActivation,
    Option.filter(() => !isChoosing(closed)),
    Option.match({
      onNone: () => closed,
      onSome: (activation) => collect(activation, closed).round,
    })
  );
};

const isTurnEnd = Move.MoveSchema.guards.EndTurn;

export const play = (
  round: Round,
  move: Move.Move
): Result.Result<Step, Refusal> =>
  Result.map(playAlone(round, move), (step) =>
    // The points of the end of the turn are not those of an activation.
    scoresAtEnd(round) && !isTurnEnd(move)
      ? scoreLast(round, step)
      : scoreAtOnce(round, step)
  );
