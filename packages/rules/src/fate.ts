import { Array, Effect, Order, pipe, Random } from "effect";

import type * as Card from "./card.ts";

const OFFERED = 3;

/**
 * All the luck of a game, cast at the start: what comes up never depends on
 * what is played, so replaying the moves always gives the same table.
 */
export interface Fate {
  readonly offers: readonly (readonly Card.Reward[])[];
  /** Per round, one random number per card: the deck is sorted by them. */
  readonly shuffles: readonly (readonly number[])[];
}

export const cast = (
  seed: number,
  {
    deckSize,
    rewards,
    rounds,
  }: {
    readonly deckSize: number;
    readonly rewards: readonly Card.Reward[];
    readonly rounds: number;
  }
): Effect.Effect<Fate> =>
  Effect.gen(function* castFate() {
    const shuffles = yield* Effect.replicateEffect(
      Effect.replicateEffect(Random.next, deckSize),
      rounds
    );

    const offers = yield* Effect.replicateEffect(
      Random.shuffle(rewards),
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
