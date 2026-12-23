import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option, pipe, Schema } from "effect";

export interface Origin {
  readonly card: Card.Id;
  readonly points: number;
}

/** What was counted, for the screen to say in the reader's language. */
const ReasonSchema = Schema.TaggedUnion({
  OnTable: { amount: Schema.Finite },
  Price: { price: Schema.Finite },
  Thawed: { amount: Schema.Finite },
  AllTilted: { amount: Schema.Finite },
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
}

export const fixed: Tally = {
  maybeReason: Option.none(),
  origins: [],
};

const because = (reason: Reason): Tally => ({
  ...fixed,
  maybeReason: Option.some(reason),
});

export const tappedWind = because(Reasons.StillTapped.make({}));

export const untappedSpring = because(Reasons.Untapped.make({}));

export const uprightEye: Tally = because(Reasons.StillUpright.make({}));

export const subtotal = ({ origins }: Tally, count: number) =>
  Array.reduce(
    Array.take(origins, count),
    0,
    (sum, { points }) => sum + points
  );

const others = (round: Round.Round, source: Card.Id, isUpright: boolean) =>
  Array.filter(
    round.table,
    ({ id, upright }) => id !== source && upright === isUpright
  );

const one = ({ id }: Card.Card) => ({ card: id, points: 1 });

const two = ({ id }: Card.Card) => ({ card: id, points: 2 });

const tallies: Partial<
  Record<Card.Kind, (round: Round.Round, card: Card.Id) => Tally>
> = {
  Flower: (round, card) => {
    const turned = others(round, card, false);
    const amount = turned.length + 1;
    const all = amount === round.table.length;

    return {
      origins: [
        { card, points: 1 },
        ...Array.map(turned, one),
        ...(all ? [{ card, points: 2 }] : []),
      ],
      maybeReason: Option.some(
        all
          ? Reasons.AllTilted.make({ amount })
          : Reasons.Tilted.make({ amount })
      ),
    };
  },
  Moon: (round, card) => {
    const frozen = Round.frozenCards(round);

    return {
      origins: [{ card, points: 2 }, ...Array.map(frozen, two)],
      maybeReason: Option.some(Reasons.Thawed.make({ amount: frozen.length })),
    };
  },
  Mountain: (round, card) => {
    const upright = others(round, card, true);

    return {
      origins: [{ card, points: 1 }, ...Array.map(upright, two)],
      maybeReason: Option.some(
        Reasons.Upright.make({ amount: upright.length })
      ),
    };
  },
  Spiral: ({ price }) => because(Reasons.Price.make({ price })),
  Sun: ({ table }) => ({
    origins: Array.map(table, one),
    maybeReason: Option.some(Reasons.OnTable.make({ amount: table.length })),
  }),
};

/** The count of a card on tilting it, with the table as it was. */
export const of = (round: Round.Round, card: Card.Id): Tally =>
  pipe(
    Round.findCard(round, card),
    Option.flatMap(({ kind }) => Option.fromNullishOr(tallies[kind])),
    Option.match({ onNone: () => fixed, onSome: (count) => count(round, card) })
  );
