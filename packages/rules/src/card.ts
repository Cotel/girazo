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

export const RewardSchema = Schema.Literals([...additions, "Flower"]);

export type Reward = typeof RewardSchema.Type;

export const KindSchema = Schema.Literals([
  ...StarterSchema.literals,
  ...additions,
]);

export type Kind = typeof KindSchema.Type;

export const starterDeck: readonly Kind[] = [
  "Star",
  "Star",
  "Eye",
  "Eye",
  "Flower",
  "RedArrows",
  "Arch",
  "GreenArrows",
];

export const IdSchema = Schema.Int.pipe(Schema.brand("CardId"));

export type Id = typeof IdSchema.Type;

export const FreezeSchema = Schema.Struct({
  /** Last turn during which it stays frozen. */
  through: Schema.Int,
});

export type Freeze = typeof FreezeSchema.Type;

export const CardSchema = Schema.Struct({
  id: IdSchema,
  /** Butterfly put it there: it leaves when the turn ends. */
  isClone: Schema.Boolean,
  kind: KindSchema,
  maybeFreeze: Schema.Option(FreezeSchema),
  upright: Schema.Boolean,
});

export type Card = typeof CardSchema.Type;

/** What pays the shared price when straightening others. */
export type Payment = "Freezing" | "Drawing" | "Points" | "Removing";

/** What is done to another card without paying the shared price. */
export type Aim = "Cloning" | "FreezingForRound" | "Straightening" | "Turning";

export interface Straightener {
  readonly payment: Payment;
  readonly reach: number;
}

const straighteners: Partial<Record<Kind, Straightener>> = {
  GreenArrows: { payment: "Freezing", reach: 2 },
  Mouth: { payment: "Removing", reach: 1 },
  Rain: { payment: "Drawing", reach: 1 },
  RedArrows: { payment: "Points", reach: 2 },
};

const aims: Partial<Record<Kind, Aim>> = {
  Arch: "Straightening",
  Butterfly: "Cloning",
  Spider: "FreezingForRound",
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
  isClone: false,
  kind,
  maybeFreeze: Option.none(),
  upright: true,
});

export const isFrozen = (card: Card, turn: number) =>
  Option.exists(card.maybeFreeze, ({ through }) => through >= turn);

/** Freezing it again would not keep it frozen any longer. */
export const isFrozenPast = (card: Card, turn: number) =>
  Option.exists(card.maybeFreeze, ({ through }) => through > turn);

/** Frozen while upright: it cannot be tilted. */
export const isHeldUpright = (card: Card, turn: number) =>
  card.upright && isFrozen(card, turn);

export const freeze = (card: Card, { through }: Freeze): Card => ({
  ...card,
  maybeFreeze: Option.some({ through }),
});

export const countTurned = (cards: readonly Card[]) =>
  Array.filter(cards, (card) => !card.upright).length;
