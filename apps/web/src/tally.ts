import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Data, Option, pipe } from "effect";

/** De dónde sale un trozo de los puntos: una carta o un hueco de la mesa. */
export type Origin = Data.TaggedEnum<{
  Counted: { readonly card: Card.Id };
  Hole: { readonly index: number };
}>;

export const Origins = Data.taggedEnum<Origin>();

/** Por qué una carta da esos puntos. */
export interface Tally {
  /** Vacío cuando los puntos son fijos: no hay nada que contar. */
  readonly origins: readonly Origin[];
  readonly reason: string;
  /** Lo que vale cada uno de `origins`. */
  readonly unit: number;
}

export const fixed: Tally = { origins: [], reason: "", unit: 0 };

export const uprightEye: Tally = { ...fixed, reason: "sigue de pie" };

const amountOf = (amount: number, one: string, many: string) =>
  `${amount} ${amount === 1 ? one : many}`;

const others = (round: Round.Round, source: Card.Id, isUpright: boolean) =>
  pipe(
    round.table,
    Array.filter(({ id, upright }) => id !== source && upright === isUpright),
    Array.map(({ id }) => Origins.Counted({ card: id }))
  );

const tallies: Partial<
  Record<Card.Kind, (round: Round.Round, card: Card.Id) => Tally>
> = {
  Flower: (round, card) => {
    const turned = others(round, card, false);

    return {
      origins: [Origins.Counted({ card }), ...turned],
      reason: amountOf(turned.length + 1, "girada", "giradas"),
      unit: 1,
    };
  },
  Moon: (round) => {
    const holes = Round.freeSpaces(round);

    return {
      origins: Array.map(
        Array.take(Array.range(round.table.length, Round.CAPACITY), holes),
        (index) => Origins.Hole({ index })
      ),
      reason: amountOf(holes, "hueco", "huecos"),
      unit: 1,
    };
  },
  Mountain: (round, card) => {
    const upright = others(round, card, true);

    return {
      origins: upright,
      reason: `${upright.length} de pie`,
      unit: 2,
    };
  },
  Spiral: ({ price }) => ({ ...fixed, reason: `precio ${price}` }),
  Sun: ({ drawPile }) => ({
    ...fixed,
    reason: `${drawPile.length} en el mazo`,
  }),
};

/** La cuenta de una carta al girarla, con la mesa tal como estaba. */
export const of = (round: Round.Round, card: Card.Id): Tally =>
  pipe(
    Round.findCard(round, card),
    Option.flatMap(({ kind }) => Option.fromNullishOr(tallies[kind])),
    Option.match({ onNone: () => fixed, onSome: (count) => count(round, card) })
  );
