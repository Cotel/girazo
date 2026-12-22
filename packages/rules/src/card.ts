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

export const BlockSchema = Schema.Struct({
  /** Turno en el que se bloqueó. */
  since: Schema.Int,
  /** Último turno durante el que sigue bloqueada. */
  through: Schema.Int,
});

export type Block = typeof BlockSchema.Type;

export const CardSchema = Schema.Struct({
  id: IdSchema,
  /** La puso Mariposa: se va al acabar el turno. */
  isClone: Schema.Boolean,
  kind: KindSchema,
  maybeBlock: Schema.Option(BlockSchema),
  upright: Schema.Boolean,
});

export type Card = typeof CardSchema.Type;

/** Con qué se paga el precio común al enderezar otras. */
export type Payment =
  | "Blocking"
  | "Drawing"
  | "Points"
  | "Removing"
  | "Turning";

/** Lo que se le hace a otra carta sin pagar el precio común. */
export type Aim = "Cloning" | "Locking";

export interface Straightener {
  readonly payment: Payment;
  readonly reach: number;
}

const straighteners: Partial<Record<Kind, Straightener>> = {
  Arch: { payment: "Turning", reach: 1 },
  GreenArrows: { payment: "Blocking", reach: 2 },
  Mouth: { payment: "Removing", reach: 1 },
  Rain: { payment: "Drawing", reach: 1 },
  RedArrows: { payment: "Points", reach: 2 },
};

const aims: Partial<Record<Kind, Aim>> = {
  Butterfly: "Cloning",
  Spider: "Locking",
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
  maybeBlock: Option.none(),
  upright: true,
});

export const isBlocked = (card: Card, turn: number) =>
  Option.exists(card.maybeBlock, ({ through }) => through >= turn);

export const wasBlockedIn = (card: Card, turn: number) =>
  Option.exists(card.maybeBlock, ({ since }) => since === turn);

/** Bloquear otra vez no la dejaría bloqueada más tiempo. */
export const isBlockedPast = (card: Card, turn: number) =>
  Option.exists(card.maybeBlock, ({ through }) => through > turn);

export const block = (card: Card, { since, through }: Block): Card => ({
  ...card,
  maybeBlock: Option.some({ since, through }),
});

export const countTurned = (cards: readonly Card[]) =>
  Array.filter(cards, (card) => !card.upright).length;
