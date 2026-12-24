import { Array, Effect, Order, pipe, Random } from "effect";

import type * as Card from "./card.ts";
import type * as Round from "./round.ts";
import type * as Shop from "./shop.ts";

/**
 * All the luck of a game, cast at the start: what comes up never depends on
 * what is played, so replaying the moves always gives the same table.
 */
export interface Fate {
  /** The rules its new moves are played with, until the game ends. */
  readonly edition: Round.Edition;
  /** Games dealt before the shop add a card for free, or remove one instead. */
  readonly hasShop: boolean;
  readonly removalPricing: Shop.RemovalPricing;
  /** Per round, every reward in the order it comes up. */
  readonly rewardShuffles: readonly (readonly Card.Reward[])[];
  /** Per round, one random number per card: the deck is sorted by them. */
  readonly shuffles: readonly (readonly number[])[];
  readonly starterDeck: readonly Card.Kind[];
}

export const cast = (
  seed: number,
  {
    deckSize,
    edition,
    hasShop,
    removalPricing,
    rewards,
    rounds,
    starterDeck,
  }: {
    readonly deckSize: number;
    readonly edition: Round.Edition;
    readonly hasShop: boolean;
    readonly removalPricing: Shop.RemovalPricing;
    readonly rewards: readonly Card.Reward[];
    readonly rounds: number;
    readonly starterDeck: readonly Card.Kind[];
  }
): Effect.Effect<Fate> =>
  Effect.gen(function* castFate() {
    const shuffles = yield* Effect.replicateEffect(
      Effect.replicateEffect(Random.next, deckSize),
      rounds
    );

    const rewardShuffles = yield* Effect.replicateEffect(
      Random.shuffle(rewards),
      rounds
    );

    return {
      edition,
      hasShop,
      removalPricing,
      rewardShuffles,
      shuffles,
      starterDeck,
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
