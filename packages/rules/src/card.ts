import { Array, Option, Schema } from "effect";

export const StarterSchema = Schema.Literals([
  "Star",
  "Eye",
  "Flower",
  "RedArrows",
  "Arch",
  "GreenArrows",
]);

/** Las que se ofrecen entre rondas. */
export const RewardSchema = Schema.Literals([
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
]);

export type Reward = typeof RewardSchema.Type;

export const KindSchema = Schema.Literals([
  ...StarterSchema.literals,
  ...RewardSchema.literals,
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
  /** Turno en el que se congeló. */
  since: Schema.Int,
  /** Último turno durante el que sigue congelada. */
  through: Schema.Int,
});

export type Freeze = typeof FreezeSchema.Type;

export const CardSchema = Schema.Struct({
  id: IdSchema,
  /** La puso Mariposa: se va al acabar el turno. */
  isClone: Schema.Boolean,
  kind: KindSchema,
  maybeFreeze: Schema.Option(FreezeSchema),
  upright: Schema.Boolean,
});

export type Card = typeof CardSchema.Type;

/** Con qué se paga el precio común al enderezar otras. */
export type Payment =
  | "Freezing"
  | "Drawing"
  | "Points"
  | "Removing"
  | "Turning";

/** Lo que se le hace a otra carta sin pagar el precio común. */
export type Aim = "Cloning" | "FreezingForRound";

export interface Straightener {
  readonly payment: Payment;
  readonly reach: number;
}

const straighteners: Partial<Record<Kind, Straightener>> = {
  Arch: { payment: "Turning", reach: 1 },
  GreenArrows: { payment: "Freezing", reach: 2 },
  Mouth: { payment: "Removing", reach: 1 },
  Rain: { payment: "Drawing", reach: 1 },
  RedArrows: { payment: "Points", reach: 2 },
};

const aims: Partial<Record<Kind, Aim>> = {
  Butterfly: "Cloning",
  Spider: "FreezingForRound",
};

export const straightener = (kind: Kind) =>
  Option.fromNullishOr(straighteners[kind]);

export const aim = (kind: Kind) => Option.fromNullishOr(aims[kind]);

/** Si al girarla hay que elegir otras cartas. */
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

export const wasFrozenIn = (card: Card, turn: number) =>
  Option.exists(card.maybeFreeze, ({ since }) => since === turn);

/** Congelar otra vez no la dejaría congelada más tiempo. */
export const isFrozenPast = (card: Card, turn: number) =>
  Option.exists(card.maybeFreeze, ({ through }) => through > turn);

export const freeze = (card: Card, { since, through }: Freeze): Card => ({
  ...card,
  maybeFreeze: Option.some({ since, through }),
});

export const countTurned = (cards: readonly Card[]) =>
  Array.filter(cards, (card) => !card.upright).length;
