import { Array, Option, Schema } from "effect";

export const StarterSchema = Schema.Literals([
  "Star",
  "Eye",
  "Flower",
  "RedArrows",
  "Arch",
  "GreenArrows",
]);

/** Earlier games keep their original offers. */
export const originalRewards = [
  "Wave",
  "Lightning",
  "Cherry",
  "Butterfly",
  "Spider",
  "Cloud",
  "Rain",
  "Mouth",
  "Moon",
  "Sun",
  "Mountain",
  "Spiral",
] as const;

const additions = [...originalRewards, "Wind", "Spring"] as const;

/** What was offered before the cards around ephemeral ones came in. */
export const rewardsBeforeBubble = [...additions, "Flower"] as const;

const latest = [
  "Top",
  "Scales",
  "Trident",
  "Key",
  "Spark",
  "Heron",
  "Broom",
  "Bubble",
] as const;

/** What was offered before the shop: none of the first deck but Flower. */
export const rewardsBeforeShop = [...rewardsBeforeBubble, ...latest] as const;

/** What the first shops sold: every kind there was but Eye and Star. */
export const rewardsBeforePassives = [
  ...rewardsBeforeShop,
  "RedArrows",
  "Arch",
  "GreenArrows",
] as const;

/** These also act on their own when something happens to another card. */
const passives = ["Bell", "Lantern", "Yoyo", "Igloo"] as const;

/** Those that score for it. Yoyo stands up instead. */
export const WatcherSchema = Schema.Literals(["Bell", "Igloo", "Lantern"]);

export type Watcher = typeof WatcherSchema.Type;

export const isWatcher = Schema.is(WatcherSchema);

/** Every kind but Eye and Star. */
export const RewardSchema = Schema.Literals([
  ...rewardsBeforePassives,
  ...passives,
]);

export type Reward = typeof RewardSchema.Type;

export const KindSchema = Schema.Literals([
  ...StarterSchema.literals,
  ...additions,
  ...latest,
  ...passives,
]);

export type Kind = typeof KindSchema.Type;

/** What games start with. Flower is only offered later. */
export const starterDeck = [
  "Star",
  "Star",
  "Eye",
  "Eye",
  "RedArrows",
  "Arch",
  "GreenArrows",
] as const;

/** What games used to start with, and the tutorial still does. */
export const starterDeckWithFlower = [
  "Star",
  "Star",
  "Eye",
  "Eye",
  "Flower",
  "RedArrows",
  "Arch",
  "GreenArrows",
] as const;

export const IdSchema = Schema.Int.pipe(Schema.brand("CardId"));

export type Id = typeof IdSchema.Type;

export const FreezeSchema = Schema.Struct({
  /** Last turn during which it stays frozen. */
  through: Schema.Int,
});

export type Freeze = typeof FreezeSchema.Type;

export const CardSchema = Schema.Struct({
  id: IdSchema,
  /** It leaves when the turn ends: a clone, or what Bubble brought. */
  isEphemeral: Schema.Boolean,
  /**
   * It cannot be straightened for the rest of the round. While upright it can
   * still be tilted. Only the games dealt while there were locks have them.
   */
  isLocked: Schema.Boolean,
  kind: KindSchema,
  maybeFreeze: Schema.Option(FreezeSchema),
  upright: Schema.Boolean,
});

export type Card = typeof CardSchema.Type;

/** What pays the shared price when straightening others. */
export type Payment = "Freezing" | "Points" | "Removing";

/** What is done to another card without paying the shared price. */
export type Aim =
  | "Chilling"
  | "Cloning"
  | "Locking"
  | "Straightening"
  | "Sweeping"
  | "Turning";

export interface Straightener {
  readonly payment: Payment;
  readonly reach: number;
}

const straighteners: Partial<Record<Kind, Straightener>> = {
  GreenArrows: { payment: "Freezing", reach: 2 },
  Key: { payment: "Points", reach: 1 },
  Mouth: { payment: "Removing", reach: 1 },
  RedArrows: { payment: "Points", reach: 2 },
};

const aims: Partial<Record<Kind, Aim>> = {
  Arch: "Straightening",
  Broom: "Sweeping",
  Butterfly: "Cloning",
  Spider: "Chilling",
  Wind: "Turning",
};

export const straightener = (kind: Kind) =>
  Option.fromNullishOr(straighteners[kind]);

export const aim = (kind: Kind) => Option.fromNullishOr(aims[kind]);

/** Whether tilting it takes choosing other cards. */
export const hasTargets = (kind: Kind) =>
  Option.isSome(straightener(kind)) || Option.isSome(aim(kind));

export const arrive = (kind: Kind, position: number): Card => ({
  id: IdSchema.make(position),
  isEphemeral: false,
  isLocked: false,
  kind,
  maybeFreeze: Option.none(),
  upright: true,
});

export const isFrozen = (card: Card, turn: number) =>
  Option.exists(card.maybeFreeze, ({ through }) => through >= turn);

export const isHeld = (card: Card, turn: number) =>
  card.isLocked || isFrozen(card, turn);

/** Frozen while upright: it cannot be tilted. */
export const isHeldUpright = (card: Card, turn: number) =>
  card.upright && isFrozen(card, turn);

/** Ice and a lock can hold the same card: whatever either forbids is forbidden. */
export const lock = (card: Card): Card => ({ ...card, isLocked: true });

export const freeze = (card: Card, { through }: Freeze): Card => ({
  ...card,
  maybeFreeze: Option.some({ through }),
});

/** Being ephemeral is not something Moon can take away. */
export const release = (card: Card): Card => ({
  ...card,
  isLocked: false,
  maybeFreeze: Option.none(),
});

export const countTurned = (cards: readonly Card[]) =>
  Array.filter(cards, (card) => !card.upright).length;
