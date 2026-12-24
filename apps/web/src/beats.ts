import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Data, Match, Option, pipe, Predicate } from "effect";

import * as Tally from "./tally.ts";

/** What happens on the table, with the second when it is seen and heard. */
export type Beat = Data.TaggedEnum<{
  Arrives: { readonly at: number; readonly card: Card.Id };
  Clones: {
    readonly at: number;
    readonly card: Card.Id;
    readonly model: Card.Id;
  };
  Freezes: { readonly at: number; readonly card: Card.Id };
  Leaves: {
    readonly at: number;
    readonly card: Card.Id;
    readonly eater: Card.Id;
  };
  Locks: { readonly at: number; readonly card: Card.Id };
  Loses: {
    readonly at: number;
    readonly card: Card.Id;
    readonly points: number;
  };
  Scores: {
    readonly at: number;
    readonly card: Card.Id;
    /** What Cherry had left waiting for these points: 1 if nothing. */
    readonly multiplier: number;
    readonly points: number;
    readonly tally: Tally.Tally;
  };
  /** A card scores for what others went through, all of it together. */
  Reacts: {
    readonly at: number;
    readonly card: Card.Id;
    readonly kind: Card.Watcher;
    readonly points: number;
    readonly tally: Tally.Tally;
  };
  /** Yoyo stands up behind another card. */
  Rebounds: { readonly at: number; readonly card: Card.Id };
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

export type Reacting = Data.TaggedEnum.Value<Beat, "Reacts">;

export type Counted = Losing | Reacting | Scoring;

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

/** From Cherry landing to its x2, and from the last points to the goal. */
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

/** How long the end bonuses are seen before the new card arrives. */
const BONUS_PAUSE = 0.45;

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

const isReacted = Round.Happened.$is("Reacted");

const isRebounded = Round.Happened.$is("Rebounded");

const isRising = Predicate.or(Round.Happened.$is("Straightened"), isRebounded);

const isEffect = Predicate.or(isScored, isRising);

/** The table just before one of the happenings, as far as poses go. */
const posesBefore = (
  round: Round.Round,
  happenings: readonly Round.Happening[]
): Round.Round =>
  Array.reduce(happenings, round, (current, happening) => {
    const isTilting = isTurned(happening);

    return isTilting || isRising(happening)
      ? {
          ...current,
          table: Array.map(current.table, (card) =>
            card.id === happening.card ? { ...card, upright: !isTilting } : card
          ),
        }
      : current;
  });

const modelOf = (moves: readonly Move.Move[], otherwise: Card.Id) =>
  pipe(
    Array.findLast(moves, isAim),
    Option.match({ onNone: () => otherwise, onSome: ({ target }) => target })
  );

type OwnHappening = Exclude<Round.Happening, { readonly _tag: "Reacted" }>;

const isOwn = (happening: Round.Happening): happening is OwnHappening =>
  !isReacted(happening);

/** A Yoyo that stands up before the last points: they may count it. */
const reboundsInMove = (happenings: readonly Round.Happening[]) =>
  pipe(
    Array.findLastIndex(happenings, isScored),
    Option.match({
      onNone: () => [],
      onSome: (index) =>
        Array.filter(Array.take(happenings, index), isRebounded),
    })
  );

/** What the move itself does, before the other cards react to it. */
const ownOf = (
  happenings: readonly Round.Happening[]
): readonly OwnHappening[] => {
  const rebounds = reboundsInMove(happenings);

  return pipe(
    happenings,
    Array.filter(isOwn),
    Array.filter(
      (happening) =>
        !isRebounded(happening) || Array.contains(rebounds, happening)
    )
  );
};

/** A card being used: it tilts, gets paid for, does its thing and scores. */
const activation = ({
  before,
  happenings: all,
  land,
  moves,
}: Played): readonly Beat[] => {
  const happenings = ownOf(all);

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

  const isReturn = (card: Card.Id) =>
    !isSource(card) &&
    Option.exists(Round.findCard(before, card), ({ kind }) =>
      Round.scoresOnReturn(kind)
    );

  const doublesReturn = Round.doublesReturns(before) && before.multiplier > 1;

  // Flame can spend the points from the first Spring on its second target: they
  // have to reach the scoreboard first, with their x2.
  const secondPayment = pipe(
    Array.findFirstIndex(happenings, isScored),
    Option.match({
      onNone: () => effectStart,
      onSome: (index) =>
        effectStart +
        FOLLOWS +
        (countBefore(index, isRebounded) + (doublesReturn ? 2 : 1)) * APART,
    })
  );

  const effectAt = (index: number) => {
    if (isFree) {
      return 0;
    }

    return countBefore(index, isScored) > 0
      ? secondPayment + FOLLOWS
      : effectStart + straightened(index) * APART;
  };

  /** Cherry's x2 is for the first move that scores, and for all of it. */
  const multiplierAt = (index: number) => {
    const isLater = pipe(
      Array.findLastIndex(
        Array.take(happenings, index),
        Round.Happened.$is("Straightened")
      ),
      Option.exists((straightening) => countBefore(straightening, isScored) > 0)
    );

    return isLater ? 1 : before.multiplier;
  };

  const scoreAt = (index: number): number => {
    const earlier = Array.take(happenings, index);

    const last = Array.findLastIndex(
      earlier,
      Round.Happened.$is("Straightened")
    );

    // The second card Flame straightens may count the Yoyos behind the first.
    const settled = Option.match(Array.findLastIndex(earlier, isRebounded), {
      onNone: () => 0,
      onSome: (rebound) => scoreAt(rebound) + APART,
    });

    if (Option.isSome(last)) {
      return Math.max(
        settled,
        effectAt(last.value) + FOLLOWS + (index - last.value - 1) * APART
      );
    }

    if (Option.contains(maybeAim, "Turning") && index > 1) {
      return land + APART;
    }

    return Math.max(land, countBefore(index, isPayment) > 0 ? EFFECT : 0);
  };

  // Only what is removed to pay is eaten: the rest leaves on its own.
  const isEating = Option.exists(
    Option.flatMap(maybeSource, (id) => Round.findCard(before, id)),
    ({ kind }) => kind === "Mouth"
  );

  return Array.map(happenings, (happening, index) =>
    Match.valueTags(happening, {
      Arrived: ({ card }): Beat => Beating.Arrives({ at: payAt(index), card }),
      Cloned: ({ card, from }): Beat =>
        Beating.Clones({
          at: land,
          card,
          model: Option.contains(maybeAim, "Cloning")
            ? modelOf(moves, from)
            : from,
        }),
      Frozen: ({ card }): Beat =>
        Beating.Freezes({
          at: isSource(card) ? land : Math.max(land, payAt(index)),
          card,
        }),
      Locked: ({ card }): Beat =>
        Beating.Locks({ at: Math.max(land, payAt(index)), card }),
      Rebounded: ({ card }): Beat =>
        Beating.Rebounds({ at: scoreAt(index), card }),
      Removed: ({ card }): Beat =>
        Beating.Leaves({
          // Mouth goes last: the others are seen going into it. Bubble bursts
          // before its cards arrive.
          at: isSource(card)
            ? Math.max(land, payAt(isEating ? happenings.length : index))
            : payAt(index),
          card,
          eater: isEating ? Option.getOrElse(maybeSource, () => card) : card,
        }),
      Scored: ({ card, points }): Beat =>
        Beating.Scores({
          at: scoreAt(index),
          card,
          multiplier:
            isReturn(card) && !Round.doublesReturns(before)
              ? 1
              : multiplierAt(index),
          points,
          tally: isReturn(card)
            ? Tally.onReturn(
                posesBefore(before, Array.take(all, all.indexOf(happening))),
                card
              )
            : Tally.of(before, card),
        }),
      Spent: ({ card, points }): Beat =>
        Beating.Loses({
          at: countBefore(index, isScored) > 0 ? secondPayment : payAt(index),
          card,
          points,
        }),
      Straightened: ({ card }): Beat =>
        Beating.Straightens({
          at: effectAt(index),
          card,
          price:
            isFree || Option.isSome(maybeAim)
              ? 0
              : before.price + straightened(index),
        }),
      Turned: ({ card }): Beat =>
        Beating.Turns({ at: isSource(card) ? 0 : APART, card }),
    })
  );
};

/** Several moves make one activation: each card reacts once, to all of it. */
const reactionsIn = (happenings: readonly Round.Happening[]) => {
  const reacted = Array.filter(happenings, isReacted);

  return Array.map(
    Array.dedupeWith(reacted, (one, other) => one.card === other.card),
    ({ card, kind }) => {
      const own = Array.filter(reacted, (other) => other.card === card);

      return {
        card,
        kind,
        points: Array.reduce(own, 0, (sum, { points }) => sum + points),
        times: Array.reduce(own, 0, (sum, { times }) => sum + times),
      };
    }
  );
};

/** When the last of these is over, with its card on the table again. */
const overAt = (beats: readonly Beat[], land: number) =>
  Array.reduce(beats, 0, (latest, beat) => {
    const isFlipping =
      Beating.$is("Turns")(beat) ||
      Beating.$is("Straightens")(beat) ||
      Beating.$is("Rebounds")(beat);

    return Math.max(latest, beat.at + (isFlipping ? land : 0));
  });

/** What the other cards do comes once the move itself has been seen. */
const reactions = (
  { happenings, land }: Played,
  own: readonly Beat[]
): readonly Beat[] => {
  const start = Math.max(overAt(own, land), lastAt(own)) + FOLLOWS;
  const seen = reboundsInMove(happenings);

  const rebounded = pipe(
    happenings,
    Array.filter(isRebounded),
    Array.filter((happening) => !Array.contains(seen, happening))
  );

  const rebounds = Array.map(rebounded, ({ card }, index) =>
    Beating.Rebounds({ at: start + index * APART, card })
  );

  const reactStart = Option.match(Array.last(rebounds), {
    onNone: () => start,
    onSome: ({ at }) => at + land + APART,
  });

  return [
    ...rebounds,
    ...Array.map(reactionsIn(happenings), ({ times, ...reaction }, index) =>
      Beating.Reacts({
        ...reaction,
        at: reactStart + index * APART,
        tally: Tally.onReaction({ kind: reaction.kind, times }),
      })
    ),
  ];
};

/** End bonuses come first; then the new card arrives. */
const turnEnd = ({ before, happenings }: Played): readonly Beat[] => {
  const bonuses = Array.filter(happenings, isScored);
  const start = Array.isReadonlyArrayEmpty(bonuses) ? 0.05 : BONUS_PAUSE;

  const arrived = Array.filter(happenings, isArrival);

  return [
    ...Array.map(bonuses, ({ card, points }, index) =>
      Beating.Scores({
        at: index * APART,
        card,
        multiplier: 1,
        points,
        tally: Tally.atTurnEnd(before, card),
      })
    ),
    ...Array.map(arrived, ({ card }) => Beating.Arrives({ at: start, card })),
  ];
};

const isTurnEnd = Move.MoveSchema.guards.EndTurn;

export const endsTurn = (moves: readonly Move.Move[]) =>
  Option.exists(Array.last(moves), isTurnEnd);

/** Puts what happened in its place in time, to see and hear it together. */
export const arrange = (played: Played): readonly Beat[] => {
  if (endsTurn(played.moves)) {
    return turnEnd(played);
  }

  const own = activation(played);

  return Array.some(played.happenings, Predicate.or(isReacted, isRebounded))
    ? [...own, ...reactions(played, own)]
    : own;
};

/** When a score is seen in full, with its count and its x2. */
export const settlesAt = ({ at, multiplier, tally: { origins } }: Scoring) =>
  at +
  Math.max(0, origins.length - 1) * COUNT_APART +
  (multiplier > 1 ? APART : 0);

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

const isCounted = (beat: Beat): beat is Counted =>
  Beating.$is("Scores")(beat) ||
  Beating.$is("Loses")(beat) ||
  Beating.$is("Reacts")(beat);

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

/** The Cherry that has just been used, if its x2 is on its way. */
export const arming = (
  after: Round.Round,
  beats: readonly Beat[]
): Option.Option<Card.Id> =>
  pipe(
    Array.findFirst(beats, Beating.$is("Turns")),
    Option.map(({ card }) => card),
    Option.filter(
      (id) =>
        after.multiplier > 1 &&
        Option.exists(
          Round.findCard(after, id),
          ({ kind }) => kind === "Cherry"
        )
    )
  );

/** When its x2 leaves the card, which has to land first. */
export const armsAt = (beats: readonly Beat[], land: number) =>
  Math.max(land, lastAt(beats)) + ARM;

const opensTurn = Move.MoveSchema.isAnyOf([
  "AddCard",
  "EndTurn",
  "RemoveCard",
  "SkipCard",
]);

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
