import { Array, Effect, Order, pipe, Random } from "effect";

import * as Card from "./card.ts";

const OFFERED = 3;

/**
 * Toda la suerte de una partida, echada al empezar. Así lo que toca no depende
 * de lo que se haga, y repetir las jugadas da siempre la misma mesa.
 */
export interface Fate {
  /** Lo que se ofrece al acabar cada ronda. */
  readonly offers: readonly (readonly Card.Reward[])[];
  /** Por ronda, un número al azar por carta: el mazo se ordena por ellos. */
  readonly shuffles: readonly (readonly number[])[];
}

export const cast = (
  seed: number,
  { deckSize, rounds }: { readonly deckSize: number; readonly rounds: number }
): Effect.Effect<Fate> =>
  Effect.gen(function* castFate() {
    const shuffles = yield* Effect.replicateEffect(
      Effect.replicateEffect(Random.next, deckSize),
      rounds
    );

    const offers = yield* Effect.replicateEffect(
      Random.shuffle(Card.RewardSchema.literals),
      rounds
    );

    return {
      offers: Array.map(offers, (kinds) => Array.take(kinds, OFFERED)),
      shuffles,
    };
  }).pipe(Random.withSeed(seed));

export const shuffle = (
  deck: readonly Card.Kind[],
  numbers: readonly number[]
): readonly Card.Kind[] =>
  pipe(
    Array.zip(deck, numbers),
    Array.sortBy(Order.mapInput(Order.Number, ([, number]) => number)),
    Array.map(([kind]) => kind)
  );
