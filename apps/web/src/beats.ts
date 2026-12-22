import type * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Data, Option, pipe, Predicate } from "effect";

import * as Tally from "./tally.ts";

/** Lo que pasa en la mesa, con el segundo en que se ve y se oye. */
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
    /** Vacío cuando es un pago que se acaba de elegir. */
    readonly reason: string;
  };
  Scores: {
    readonly at: number;
    readonly card: Card.Id;
    readonly isDoubled: boolean;
    readonly points: number;
    readonly tally: Tally.Tally;
  };
  /** `price` es lo pagado por enderezarla: 0 si es gratis. */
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

/** Lo que tarda en caer una carta que gira, en segundos. */
export const LAND = 0.33;

/** Con «reducir movimiento» no salta: gira y ya está. */
export const LAND_STILL = 0.12;

/** Entre dos cosas parecidas: cada una se distingue de la anterior. */
export const APART = 0.13;

/** Entre dos cartas que pagan, que pueden ser muchas. */
const PAY_APART = 0.06;

/** Entre dos cartas de una cuenta. */
export const COUNT_APART = 0.055;

/** Entre las cartas del reparto. */
export const DEAL_APART = 0.12;

/** Lo que tarda en posarse una carta que llega del mazo. */
export const FALL = 0.48;

/** De los puntos de Cereza a su x2, y de los que faltaban a la meta. */
export const ARM = 0.2;

/** Lo que se queda una cifra en su carta antes de irse al marcador. */
const HOLD = 0.5;

/** Una resta que nadie ha pedido se lee entera, con su motivo. */
const HOLD_LOSS = 1.1;

/** Lo que tarda una cifra de la carta al marcador. */
export const FLIGHT = 0.45;

/** Del último punto que llega a hablar de la jugada: se ve antes el total. */
const BREATH = 0.35;

const PAY = 0.28;

const EFFECT = 0.56;

/** Lo que se ve sumar a los ojos antes de que llegue la carta. */
const EYES = 0.45;

/** Del pago a su efecto, y del efecto a sus puntos. */
const FOLLOWS = 0.18;

export interface Played {
  readonly before: Round.Round;
  readonly happenings: readonly Round.Happening[];
  readonly land: number;
  /** Todas las de la partida, con la recién jugada al final. */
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

const PENALTY_REASON = `congelada en el turno ${Round.TURNS}`;

/** Una carta que se usa: gira, se paga, hace lo suyo y suma. */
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

  const isSpider = pipe(
    maybeSource,
    Option.flatMap((id) => Round.findCard(before, id)),
    Option.exists(({ kind }) => kind === "Spider")
  );

  const isFree = Round.PhaseSchema.guards.ChoosingFree(before.phase);
  const payStart = Option.isSome(maybeSource) ? PAY : 0;

  const countBefore = (
    index: number,
    counts: (happening: Round.Happening) => boolean
  ) => Array.filter(Array.take(happenings, index), counts).length;

  const isPayment = (happening: Round.Happening) =>
    !isEffect(happening) && happening !== happenings[0];

  // Las que llegan del mazo se ven venir de una en una.
  const apart = Array.some(happenings, isArrival) ? DEAL_APART : PAY_APART;

  const payAt = (index: number) =>
    payStart + countBefore(index, isPayment) * apart;

  // El efecto espera a que se vea el pago entero, aunque sea de muchas cartas.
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
          isForRound: isSpider,
        }),
      Penalized: ({ card, points }): Beat =>
        Beating.Loses({
          at: payAt(index),
          card,
          points,
          reason: PENALTY_REASON,
        }),
      Removed: ({ card }): Beat =>
        Beating.Leaves({
          at: payAt(index),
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
        Beating.Loses({ at: payAt(index), card, points, reason: "" }),
      Straightened: ({ card }): Beat =>
        Beating.Straightens({
          at: effectAt(index),
          card,
          price: isFree ? 0 : before.price + straightened(index),
        }),
      Turned: ({ card }): Beat =>
        Beating.Turns({ at: index === 0 ? 0 : payAt(index), card }),
    })
  );
};

/** Primero suman los ojos; luego se resta, o llega la carta nueva. */
const turnEnd = ({ happenings }: Played): readonly Beat[] => {
  const eyes = Array.filter(happenings, isScored);
  const start = Array.isReadonlyArrayEmpty(eyes) ? 0.05 : EYES;

  const lost = Array.filter(happenings, Round.Happened.$is("Penalized"));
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
    ...Array.map(lost, ({ card, points }, index) =>
      Beating.Loses({
        at: start + index * APART,
        card,
        points,
        reason: PENALTY_REASON,
      })
    ),
    ...Array.map(arrived, ({ card }) => Beating.Arrives({ at: start, card })),
  ];
};

const isTurnEnd = Move.MoveSchema.guards.EndTurn;

export const endsTurn = (moves: readonly Move.Move[]) =>
  Option.exists(Array.last(moves), isTurnEnd);

/** Pone en su sitio lo que ha pasado, para verlo y oírlo a la vez. */
export const arrange = (played: Played): readonly Beat[] =>
  endsTurn(played.moves) ? turnEnd(played) : activation(played);

/** Cuándo se ve entera una puntuación: con su cuenta y su x2. */
export const settlesAt = ({ at, isDoubled, tally: { origins } }: Scoring) =>
  at + Math.max(0, origins.length - 1) * COUNT_APART + (isDoubled ? APART : 0);

export const lastAt = (beats: readonly Beat[]) =>
  Array.reduce(beats, 0, (latest, beat) =>
    Math.max(latest, Beating.$is("Scores")(beat) ? settlesAt(beat) : beat.at)
  );

/** Cuándo deja la carta su cifra, ya leída, para irse al marcador. */
export const leavesAt = (beat: Counted) =>
  Beating.$is("Scores")(beat)
    ? settlesAt(beat) + HOLD
    : beat.at + (beat.reason === "" ? HOLD : HOLD_LOSS);

/** Cuándo cambia el marcador. Sin movimiento no hay viaje que esperar. */
export const paidAt = (beat: Counted, hasMotion: boolean) => {
  if (hasMotion) {
    return leavesAt(beat) + FLIGHT;
  }

  return Beating.$is("Scores")(beat) ? settlesAt(beat) : beat.at;
};

const isCounted = Predicate.or(Beating.$is("Scores"), Beating.$is("Loses"));

/** Cuándo está el marcador al día con lo que ha pasado. */
export const allPaidAt = (beats: readonly Beat[], hasMotion: boolean) =>
  Array.reduce(Array.filter(beats, isCounted), 0, (latest, beat) =>
    Math.max(latest, paidAt(beat, hasMotion))
  );

/**
 * Cuándo se ha entendido la jugada: cifras leídas y cartas posadas. Vale igual
 * con movimiento que sin él, porque leer cuesta lo mismo.
 */
export const understoodAt = (beats: readonly Beat[]) =>
  Array.isReadonlyArrayEmpty(beats)
    ? 0
    : Math.max(lastAt(beats) + FALL, allPaidAt(beats, true) + BREATH);

/** Solo Cereza suma y deja un x2: las demás lo gastan al sumar. */
export const armsDouble = (after: Round.Round, beats: readonly Beat[]) =>
  after.isDoubling && Array.some(beats, Beating.$is("Scores"));

const opensTurn = Move.MoveSchema.isAnyOf(["AddCard", "EndTurn", "RemoveCard"]);

const isActivation = Move.MoveSchema.isAnyOf([
  "DrawCard",
  "StraightenItself",
  "Turn",
]);

/** Cartas usadas en este turno: cuantas más, más crece todo. */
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
