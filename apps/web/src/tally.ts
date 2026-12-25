import * as Card from "@girazo/rules/card";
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
  /** From ice or a lock, in the games that have both. */
  Freed: { amount: Schema.Finite },
  Thawed: { amount: Schema.Finite },
  AllTilted: { amount: Schema.Finite },
  /** Upright cards beside Heron, and what it adds once for them. */
  Accompanied: { amount: Schema.Finite, extra: Schema.Finite },
  /** Cards tilted earlier this turn, for Lightning. */
  TiltedBefore: { amount: Schema.Finite },
  StillTapped: { kind: Card.KindSchema },
  Untapped: {},
  StillUpright: { kind: Card.KindSchema },
  /** Cards that have just stood up, for Bell. */
  StoodUp: { amount: Schema.Finite },
  Tilted: { amount: Schema.Finite },
  /** Cards that have just frozen, for Igloo. */
  Froze: { amount: Schema.Finite },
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

const atPrice = ({ price }: Round.Round) =>
  because(Reasons.Price.make({ price }));

const one = ({ id }: Card.Card) => ({ card: id, points: 1 });

const two = ({ id }: Card.Card) => ({ card: id, points: 2 });

const sumOfUpright = (
  cards: readonly Card.Card[],
  points: number
): Pick<Tally, "maybeReason" | "origins"> => ({
  maybeReason: Option.some(Reasons.Upright.make({ amount: cards.length })),
  origins: Array.map(cards, ({ id }) => ({ card: id, points })),
});

/** One that has left the table is counted on the card that scores. */
const countTurned = (round: Round.Round, card: Card.Id): Tally => ({
  origins: [
    { card, points: 3 },
    ...Array.map(round.turnedCards, (id) => ({
      card: Option.isSome(Round.findCard(round, id)) ? id : card,
      points: 1,
    })),
  ],
  maybeReason: Option.some(
    Reasons.TiltedBefore.make({ amount: round.turnedCards.length })
  ),
});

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
  Lightning: (round, card) =>
    Round.hasLocks(round) ? fixed : countTurned(round, card),
  Moon: (round, card) => {
    const held = Round.heldCards(round);
    const count = { amount: held.length };

    return {
      origins: [{ card, points: 2 }, ...Array.map(held, two)],
      maybeReason: Option.some(
        Round.hasLocks(round)
          ? Reasons.Freed.make(count)
          : Reasons.Thawed.make(count)
      ),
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
  Key: atPrice,
  Scales: atPrice,
  Spiral: atPrice,
  Sun: ({ table }) => ({
    origins: Array.map(table, one),
    maybeReason: Option.some(Reasons.OnTable.make({ amount: table.length })),
  }),
};

const endTallies: Partial<
  Record<Card.Kind, (round: Round.Round, card: Card.Id) => Tally>
> = {
  Cherry: () => because(Reasons.StillTapped.make({ kind: "Cherry" })),
  Eye: () => because(Reasons.StillUpright.make({ kind: "Eye" })),
  Heron: (round, card) => {
    const company = others(round, card, true);
    const counted = sumOfUpright(company, 1);
    const extra = Round.companyPoints(round);

    return extra === 0 || Array.isReadonlyArrayEmpty(company)
      ? counted
      : {
          origins: [...counted.origins, { card, points: extra }],
          maybeReason: Option.some(
            Reasons.Accompanied.make({ amount: company.length, extra })
          ),
        };
  },
  Trident: atPrice,
  Wind: () => because(Reasons.StillTapped.make({ kind: "Wind" })),
};

const countWith = (
  counts: typeof tallies,
  round: Round.Round,
  card: Card.Id
): Tally =>
  pipe(
    Round.findCard(round, card),
    Option.flatMap(({ kind }) => Option.fromNullishOr(counts[kind])),
    Option.match({ onNone: () => fixed, onSome: (count) => count(round, card) })
  );

/** The count of a card on tilting it, with the table as it was. */
export const of = (round: Round.Round, card: Card.Id) =>
  countWith(tallies, round, card);

/** Why a card scores when the turn ends. */
export const atTurnEnd = (round: Round.Round, card: Card.Id) =>
  countWith(endTallies, round, card);

/** Why a card scores on being straightened. */
export const onReturn = (round: Round.Round, card: Card.Id): Tally =>
  Option.exists(Round.findCard(round, card), ({ kind }) => kind === "Top")
    ? sumOfUpright(
        Array.take(others(round, card, true), Round.TOP_COUNT),
        Round.TOP_POINTS
      )
    : because(Reasons.Untapped.make({}));

const reactionReasons: Record<Card.Watcher, (amount: number) => Reason> = {
  Bell: (amount) => Reasons.StoodUp.make({ amount }),
  Igloo: (amount) => Reasons.Froze.make({ amount }),
  Lantern: (amount) => Reasons.Tilted.make({ amount }),
};

/** Why a card scores for what others went through. */
export const onReaction = ({
  kind,
  times,
}: {
  readonly kind: Card.Watcher;
  readonly times: number;
}): Tally => because(reactionReasons[kind](times));
