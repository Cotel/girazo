import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Data, Option, pipe, Predicate } from "effect";

import * as Tally from "./tally.ts";

/** What happens on the table, with the second when it is seen and heard. */
export type Beat = Data.TaggedEnum<{
  Arrives: { readonly at: number; readonly card: Card.Id };
  Clones: {
    readonly at: number;
    readonly card: Card.Id;
    readonly model: Card.Id;
  };
  Freezes: {
    readonly at: number;
    readonly card: Card.Id;
    readonly isForRound: boolean;
  };
  Leaves: {
    readonly at: number;
    readonly card: Card.Id;
    readonly eater: Card.Id;
  };
  Loses: {
    readonly at: number;
    readonly card: Card.Id;
    readonly points: number;
  };
  Scores: {
    readonly at: number;
    readonly card: Card.Id;
    readonly isDoubled: boolean;
    readonly points: number;
    readonly tally: Tally.Tally;
  };
  /** `price` is what was paid to straighten it: 0 if it was free. */
  Straightens: {
    readonly at: number;
    readonly card: Card.Id;
    readonly price: number;
  };
  Turns: { readonly at: number; readonly card: Card.Id };
}>;

export type Scoring = Data.TaggedEnum.Value<Beat, "Scores">;

export type Losing = Data.TaggedEnum.Value<Beat, "Loses">;

export type Counted = Losing | Scoring;

export const Beating = Data.taggedEnum<Beat>();

/** How long a tilting card takes to land, in seconds. */
export const LAND = 0.33;

/** With reduced motion it does not jump: it tilts and that is all. */
export const LAND_STILL = 0.12;

/** Between two similar things, so each one stands apart from the last. */
export const APART = 0.13;

/** Between two cards that pay, which can be many. */
const PAY_APART = 0.06;

/** Between two cards of a count. */
export const COUNT_APART = 0.055;

/** Between the cards of the deal. */
export const DEAL_APART = 0.12;

/** How long a card coming from the deck takes to settle. */
export const FALL = 0.48;

/** From Cherry's points to its x2, and from the last points to the goal. */
export const ARM = 0.2;

/** How long a figure stays on its card before leaving for the scoreboard. */
const HOLD = 0.5;

/** How long a figure takes from the card to the scoreboard. */
export const FLIGHT = 0.45;

/**
 * From the last point landing to talking about the move: the total is seen
 * first.
 */
const BREATH = 0.35;

const PAY = 0.28;

const EFFECT = 0.56;

/** How long the Eyes are seen scoring before the new card arrives. */
const EYES = 0.45;

/** From a payment to its effect, and from the effect to its points. */
const FOLLOWS = 0.18;

export interface Played {
  readonly before: Round.Round;
  readonly happenings: readonly Round.Happening[];
  readonly land: number;
  /** Every move of the game, with the one just played last. */
  readonly moves: readonly Move.Move[];
}

const isAim = Move.MoveSchema.guards.Aim;

const isTurned = Round.Happened.$is("Turned");

const isScored = Round.Happened.$is("Scored");

const isArrival = Round.Happened.$is("Arrived");

const isEffect = (happening: Round.Happening) =>
  isScored(happening) || Round.Happened.$is("Straightened")(happening);

const modelOf = (moves: readonly Move.Move[], otherwise: Card.Id) =>
  pipe(
    Array.findLast(moves, isAim),
    Option.match({ onNone: () => otherwise, onSome: ({ target }) => target })
  );

/** A card being used: it tilts, gets paid for, does its thing and scores. */
const activation = ({
  before,
  happenings,
  land,
  moves,
}: Played): readonly Beat[] => {
  const maybeSource = pipe(
    Array.head(happenings),
    Option.filter(isTurned),
    Option.map(({ card }) => card)
  );

  const isSource = (card: Card.Id) => Option.contains(maybeSource, card);

  const maybeAim = pipe(
    maybeSource,
    Option.flatMap((id) => Round.findCard(before, id)),
    Option.flatMap(({ kind }) => Card.aim(kind))
  );

  const isFree = Round.PhaseSchema.guards.ChoosingFree(before.phase);
  const payStart = Option.isSome(maybeSource) ? PAY : 0;

  const countBefore = (
    index: number,
    counts: (happening: Round.Happening) => boolean
  ) => Array.filter(Array.take(happenings, index), counts).length;

  const isPayment = (happening: Round.Happening) =>
    !isEffect(happening) && happening !== happenings[0];

  // Cards coming from the deck are seen arriving one at a time.
  const apart = Array.some(happenings, isArrival) ? DEAL_APART : PAY_APART;

  const payAt = (index: number) =>
    payStart + countBefore(index, isPayment) * apart;

  // The effect waits until the whole payment is seen, however many cards it
  // takes.
  const effectStart = Option.isSome(maybeSource)
    ? Math.max(EFFECT, payAt(happenings.length) + FOLLOWS)
    : FOLLOWS;

  const straightened = (index: number) =>
    countBefore(index, Round.Happened.$is("Straightened"));

  const effectAt = (index: number) =>
    isFree ? 0 : effectStart + straightened(index) * APART;

  const scoreAt = (index: number) => {
    const hasEffect = straightened(index) > 0;

    return hasEffect
      ? effectAt(index) - APART + FOLLOWS
      : Math.max(land, countBefore(index, isPayment) > 0 ? EFFECT : 0);
  };

  return Array.map(happenings, (happening, index) =>
    Round.Happened.$match(happening, {
      Arrived: ({ card }): Beat => Beating.Arrives({ at: payAt(index), card }),
      Cloned: ({ card, from }): Beat =>
        Beating.Clones({ at: land, card, model: modelOf(moves, from) }),
      Frozen: ({ card }): Beat =>
        Beating.Freezes({
          at: isSource(card) ? land : Math.max(land, payAt(index)),
          card,
          isForRound: Option.contains(maybeAim, "FreezingForRound"),
        }),
      Removed: ({ card }): Beat =>
        Beating.Leaves({
          // Mouth goes last: the others are seen going into it.
          at: isSource(card)
            ? Math.max(land, payAt(happenings.length))
            : payAt(index),
          card,
          eater: Option.getOrElse(maybeSource, () => card),
        }),
      Scored: ({ card, points }): Beat =>
        Beating.Scores({
          at: scoreAt(index),
          card,
          isDoubled: before.isDoubling && countBefore(index, isScored) === 0,
          points,
          tally: isSource(card) ? Tally.of(before, card) : Tally.fixed,
        }),
      Spent: ({ card, points }): Beat =>
        Beating.Loses({ at: payAt(index), card, points }),
      Straightened: ({ card }): Beat =>
        Beating.Straightens({
          at: effectAt(index),
          card,
          price:
            isFree || Option.isSome(maybeAim)
              ? 0
              : before.price + straightened(index),
        }),
      Turned: ({ card }): Beat => Beating.Turns({ at: 0, card }),
    })
  );
};

/** Eyes score first; then the new card arrives. */
const turnEnd = ({ happenings }: Played): readonly Beat[] => {
  const eyes = Array.filter(happenings, isScored);
  const start = Array.isReadonlyArrayEmpty(eyes) ? 0.05 : EYES;

  const arrived = Array.filter(happenings, isArrival);

  return [
    ...Array.map(eyes, ({ card, points }, index) =>
      Beating.Scores({
        at: index * APART,
        card,
        isDoubled: false,
        points,
        tally: Tally.uprightEye,
      })
    ),
    ...Array.map(arrived, ({ card }) => Beating.Arrives({ at: start, card })),
  ];
};

const isTurnEnd = Move.MoveSchema.guards.EndTurn;

export const endsTurn = (moves: readonly Move.Move[]) =>
  Option.exists(Array.last(moves), isTurnEnd);

/** Puts what happened in its place in time, to see and hear it together. */
export const arrange = (played: Played): readonly Beat[] =>
  endsTurn(played.moves) ? turnEnd(played) : activation(played);

/** When a score is seen in full, with its count and its x2. */
export const settlesAt = ({ at, isDoubled, tally: { origins } }: Scoring) =>
  at + Math.max(0, origins.length - 1) * COUNT_APART + (isDoubled ? APART : 0);

export const lastAt = (beats: readonly Beat[]) =>
  Array.reduce(beats, 0, (latest, beat) =>
    Math.max(latest, Beating.$is("Scores")(beat) ? settlesAt(beat) : beat.at)
  );

/** When the figure, already read, leaves the card for the scoreboard. */
export const leavesAt = (beat: Counted) =>
  (Beating.$is("Scores")(beat) ? settlesAt(beat) : beat.at) + HOLD;

/**
 * When the scoreboard changes. Without motion there is no flight to wait for.
 */
export const paidAt = (beat: Counted, hasMotion: boolean) => {
  if (hasMotion) {
    return leavesAt(beat) + FLIGHT;
  }

  return Beating.$is("Scores")(beat) ? settlesAt(beat) : beat.at;
};

const isCounted = Predicate.or(Beating.$is("Scores"), Beating.$is("Loses"));

/** When the scoreboard has caught up with what happened. */
export const allPaidAt = (beats: readonly Beat[], hasMotion: boolean) =>
  Array.reduce(Array.filter(beats, isCounted), 0, (latest, beat) =>
    Math.max(latest, paidAt(beat, hasMotion))
  );

/**
 * When the move has been understood: figures read and cards settled. It is the
 * same with motion and without, because reading takes just as long.
 */
export const understoodAt = (beats: readonly Beat[]) =>
  Array.isReadonlyArrayEmpty(beats)
    ? 0
    : Math.max(lastAt(beats) + FALL, allPaidAt(beats, true) + BREATH);

/**
 * Only Cherry scores and leaves an x2 behind: the others spend it by scoring.
 */
export const armsDouble = (after: Round.Round, beats: readonly Beat[]) =>
  after.isDoubling && Array.some(beats, Beating.$is("Scores"));

const opensTurn = Move.MoveSchema.isAnyOf(["AddCard", "EndTurn", "RemoveCard"]);

const isActivation = Move.MoveSchema.isAnyOf([
  "DrawCard",
  "StraightenItself",
  "Turn",
]);

/** Cards used this turn: the more there are, the bigger everything gets. */
export const streak = (moves: readonly Move.Move[]) =>
  pipe(
    Array.findLastIndex(moves, opensTurn),
    Option.match({
      onNone: () => moves,
      onSome: (index) => Array.drop(moves, index + 1),
    }),
    Array.filter(isActivation),
    Array.length
  );
