import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Data, Option, pipe, Schema } from "effect";

/**
 * Where part of the points comes from: a card or an empty slot of the table.
 */
export type Origin = Data.TaggedEnum<{
  Counted: { readonly card: Card.Id };
  Hole: { readonly index: number };
}>;

export const Origins = Data.taggedEnum<Origin>();

/** What was counted, for the screen to say in the reader's language. */
const ReasonSchema = Schema.TaggedUnion({
  InDeck: { amount: Schema.Finite },
  Price: { price: Schema.Finite },
  Spaces: { amount: Schema.Finite },
  StillTapped: {},
  Untapped: {},
  StillUpright: {},
  Tilted: { amount: Schema.Finite },
  Upright: { amount: Schema.Finite },
});

export type Reason = typeof ReasonSchema.Type;

export const { cases: Reasons, match: matchReason } = ReasonSchema;

/** Why a card gives those points. */
export interface Tally {
  readonly maybeReason: Option.Option<Reason>;
  /** Empty when the points are fixed: there is nothing to count. */
  readonly origins: readonly Origin[];
  /** What each of `origins` is worth. */
  readonly unit: number;
}

export const fixed: Tally = {
  maybeReason: Option.none(),
  origins: [],
  unit: 0,
};

const because = (reason: Reason): Tally => ({
  ...fixed,
  maybeReason: Option.some(reason),
});

export const tappedWind = because(Reasons.StillTapped.make({}));

export const untappedSpring = because(Reasons.Untapped.make({}));

export const uprightEye: Tally = because(Reasons.StillUpright.make({}));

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
      maybeReason: Option.some(
        Reasons.Tilted.make({ amount: turned.length + 1 })
      ),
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
      maybeReason: Option.some(Reasons.Spaces.make({ amount: holes })),
      unit: 1,
    };
  },
  Mountain: (round, card) => {
    const upright = others(round, card, true);

    return {
      origins: upright,
      maybeReason: Option.some(
        Reasons.Upright.make({ amount: upright.length })
      ),
      unit: 2,
    };
  },
  Spiral: ({ price }) => because(Reasons.Price.make({ price })),
  Sun: ({ drawPile }) =>
    because(Reasons.InDeck.make({ amount: drawPile.length })),
};

/** The count of a card on tilting it, with the table as it was. */
export const of = (round: Round.Round, card: Card.Id): Tally =>
  pipe(
    Round.findCard(round, card),
    Option.flatMap(({ kind }) => Option.fromNullishOr(tallies[kind])),
    Option.match({ onNone: () => fixed, onSome: (count) => count(round, card) })
  );
