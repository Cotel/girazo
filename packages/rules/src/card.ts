import { Array, Option, Schema } from "effect";

export const KindSchema = Schema.Literals([
  "Star",
  "Eye",
  "Flower",
  "RedArrows",
  "Arch",
  "GreenArrows",
]);

export type Kind = typeof KindSchema.Type;

export const deck: readonly Kind[] = [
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

export const CardSchema = Schema.Struct({
  id: IdSchema,
  kind: KindSchema,
  /** Último turno durante el que sigue bloqueada. */
  maybeBlockedThrough: Schema.Option(Schema.Int),
  upright: Schema.Boolean,
});

export type Card = typeof CardSchema.Type;

export type Payment = "Blocking" | "Points" | "Turning";

export interface Straightener {
  readonly payment: Payment;
  readonly reach: number;
}

const effects: Record<Kind, Option.Option<Straightener>> = {
  Arch: Option.some({ payment: "Turning", reach: 1 }),
  Eye: Option.none(),
  Flower: Option.none(),
  GreenArrows: Option.some({ payment: "Blocking", reach: 2 }),
  RedArrows: Option.some({ payment: "Points", reach: 2 }),
  Star: Option.none(),
};

export const straightener = (kind: Kind) => effects[kind];

export const arrive = (kind: Kind, position: number): Card => ({
  id: IdSchema.make(position),
  kind,
  maybeBlockedThrough: Option.none(),
  upright: true,
});

export const isBlocked = (card: Card, turn: number) =>
  Option.exists(card.maybeBlockedThrough, (through) => through >= turn);

/** Bloqueada en este mismo turno: dura hasta que acabe el siguiente. */
export const wasBlockedIn = (card: Card, turn: number) =>
  Option.contains(card.maybeBlockedThrough, turn + 1);

export const block = (card: Card, turn: number): Card => ({
  ...card,
  maybeBlockedThrough: Option.some(turn + 1),
});

export const countTurned = (cards: readonly Card[]) =>
  Array.filter(cards, (card) => !card.upright).length;
