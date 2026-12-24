import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Order, Result } from "effect";

import * as Card from "../src/card.ts";
import type * as Fate from "../src/fate.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import * as Run from "../src/run.ts";

const { cases } = Move.MoveSchema;

const renew = cases.RenewOffer.make({});

const skip = cases.SkipCard.make({});

const add = (kind: Card.Reward) => cases.AddCard.make({ kind });

const remove = (kind: Card.Kind) => cases.RemoveCard.make({ kind });

/** Unshuffled: ten rewards, so three whole offers and one card left over. */
const inOrder: Fate.Fate = {
  edition: "Current",
  hasShop: true,
  removalPricing: "Rising",
  rewardShuffles: Array.replicate(
    Array.take(Card.RewardSchema.literals, 10),
    Run.ROUNDS
  ),
  shuffles: Array.replicate(
    Array.makeBy(20, (index) => index),
    Run.ROUNDS
  ),
  starterDeck: Card.starterDeckWithFlower,
};

const playAll = (run: Run.Run, moves: readonly Move.Move[]) =>
  Array.reduce(moves, run, (current, move) =>
    Result.getOrThrow(
      Result.map(Run.play(inOrder, current, move), (step) => step.run)
    )
  );

const refuses = (run: Run.Run, move: Move.Move) =>
  Result.isFailure(Run.play(inOrder, run, move));

const endingWith = (run: Run.Run, surplus: number): Run.Run => ({
  ...run,
  round: {
    ...run.round,
    points: Run.goalOf(run) + surplus,
    table: [],
    turn: Round.TURNS,
  },
});

const finishWithSurplus = (run: Run.Run, surplus: number) =>
  playAll(endingWith(run, surplus), [cases.EndTurn.make({})]);

const start = Run.start(inOrder);

const shopWith = (surplus: number) => finishWithSurplus(start, surplus);

const moneyLeft = (run: Run.Run) =>
  Run.StageSchema.guards.Shopping(run.stage)
    ? Option.some(Run.moneyOf(run, run.stage.shop))
    : Option.none();

describe("the shop", () => {
  it("gives one card for free, which starts the next round", () => {
    const broke = shopWith(0);
    const next = playAll(broke, [add("Lightning")]);

    assert.deepStrictEqual(moneyLeft(broke), Option.some(0));
    assert.strictEqual(next.number, 2);
    assert.strictEqual(next.round.points, 0);
    assert.deepStrictEqual(next.deck, [...inOrder.starterDeck, "Lightning"]);
  });

  it("sells nothing one point short", () => {
    assert.isTrue(refuses(shopWith(7), renew));
    assert.isFalse(refuses(shopWith(8), renew));
    assert.isTrue(refuses(shopWith(7), remove("Star")));
    assert.isFalse(refuses(shopWith(8), remove("Star")));
  });

  it("shows three unseen cards, for 8 and then for 16", () => {
    const renewed = playAll(shopWith(30), [renew]);
    const again = playAll(renewed, [renew]);

    assert.deepStrictEqual(Run.offerOf(renewed.stage), [
      "Butterfly",
      "Spider",
      "Cloud",
    ]);
    assert.deepStrictEqual(moneyLeft(renewed), Option.some(22));
    assert.deepStrictEqual(Run.offerOf(again.stage), ["Rain", "Mouth", "Moon"]);
    assert.deepStrictEqual(moneyLeft(again), Option.some(6));
  });

  it("only lets the last three be taken", () => {
    const renewed = playAll(shopWith(8), [renew]);

    assert.isTrue(refuses(renewed, add("Lightning")));
    assert.isFalse(refuses(renewed, add("Cloud")));
  });

  it("stops when fewer than three cards are left to see", () => {
    const seen = playAll(shopWith(500), [renew, renew]);

    assert.isTrue(refuses(seen, renew));
  });

  it("removes one copy for 8, once, and stays open", () => {
    const removed = playAll(shopWith(60), [remove("Eye")]);

    assert.strictEqual(removed.number, 1);
    assert.deepStrictEqual(moneyLeft(removed), Option.some(52));
    assert.deepStrictEqual(removed.deck, [
      "Star",
      "Star",
      "Eye",
      "Flower",
      "RedArrows",
      "Arch",
      "GreenArrows",
    ]);
    assert.isTrue(refuses(removed, remove("Eye")));
  });

  it("removes neither a missing card nor one from a deck of 6", () => {
    const shop = shopWith(60);
    const smallest = { ...shop, deck: Array.take(shop.deck, 6) };

    assert.isTrue(refuses(shop, remove("Moon")));
    assert.isTrue(refuses(smallest, remove("Star")));
  });

  it("costs the same in any order", () => {
    const shop = shopWith(28);

    assert.deepStrictEqual(
      playAll(shop, [renew, remove("Star")]),
      playAll(shop, [remove("Star"), renew])
    );
  });

  it("starts over in the next round, without the money left", () => {
    const next = playAll(shopWith(60), [renew, remove("Star"), add("Cloud")]);
    const shop = finishWithSurplus(next, 8);

    assert.deepStrictEqual(moneyLeft(shop), Option.some(8));
    assert.deepStrictEqual(moneyLeft(playAll(shop, [renew])), Option.some(0));
  });

  it("asks 8 more for each card removed in the whole game", () => {
    const first = playAll(shopWith(60), [renew, remove("Star"), add("Cloud")]);
    const second = finishWithSurplus(first, 16);

    assert.deepStrictEqual(
      moneyLeft(playAll(second, [remove("Star")])),
      Option.some(0)
    );

    // Leaving a shop without removing anything does not make it dearer.
    const third = finishWithSurplus(playAll(second, [skip]), 15);

    assert.isTrue(refuses(third, remove("Star")));
    assert.deepStrictEqual(moneyLeft(playAll(third, [renew])), Option.some(7));

    const fourth = finishWithSurplus(
      playAll(finishWithSurplus(playAll(third, [skip]), 16), [
        remove("Star"),
        skip,
      ]),
      24
    );

    assert.deepStrictEqual(
      moneyLeft(playAll(fourth, [remove("Eye")])),
      Option.some(0)
    );
  });

  it("always asks 20 in the games dealt with that price", () => {
    const older: Fate.Fate = { ...inOrder, removalPricing: "Fixed" };

    const playOlder = (run: Run.Run, move: Move.Move) =>
      Result.map(Run.play(older, run, move), (step) => step.run);

    const shopAfter = (run: Run.Run, surplus: number) =>
      Result.getOrThrow(
        playOlder(endingWith(run, surplus), cases.EndTurn.make({}))
      );

    let run = Run.start(older);

    for (const kind of ["Star", "Star"] as const) {
      assert.isTrue(
        Result.isFailure(playOlder(shopAfter(run, 19), remove(kind)))
      );
      const removed = playOlder(shopAfter(run, 20), remove(kind));
      run = Result.getOrThrow(
        Result.flatMap(removed, (r) => playOlder(r, skip))
      );
    }

    assert.strictEqual(run.deck.length, Run.SMALLEST_DECK);
  });

  it("can be left without a card, with something bought or not", () => {
    const untouched = playAll(shopWith(60), [skip]);
    const removed = playAll(shopWith(60), [remove("Eye"), renew, skip]);

    assert.strictEqual(untouched.number, 2);
    assert.deepStrictEqual(untouched.deck, inOrder.starterDeck);
    assert.strictEqual(untouched.round.points, 0);
    assert.strictEqual(removed.number, 2);
    assert.strictEqual(removed.deck.length, inOrder.starterDeck.length - 1);
  });

  it("asks for a card in the games dealt before the passive cards", () => {
    const older: Fate.Fate = { ...inOrder, edition: "WithLocks" };

    assert.isTrue(Result.isFailure(Run.play(older, shopWith(60), skip)));
    assert.isTrue(Result.isSuccess(Run.play(inOrder, shopWith(60), skip)));
  });

  it("never leaves fewer cards than a round deals, however often it is left", () => {
    let run = shopWith(20);

    for (const kind of ["Star", "Star"] as const) {
      run = finishWithSurplus(playAll(run, [remove(kind), skip]), 20);
    }

    assert.strictEqual(run.deck.length, Run.SMALLEST_DECK);
    assert.isTrue(refuses(run, remove("Eye")));

    // The last card comes in the last turn, and the pile runs out.
    const dealt = playAll(run, [skip]);

    const lastTurn = Array.reduce(
      Array.range(2, Round.TURNS),
      dealt,
      (current) => playAll(current, [cases.EndTurn.make({})])
    );

    assert.strictEqual(lastTurn.round.table.length, Round.DEALT);
    assert.deepStrictEqual(lastTurn.round.drawPile, []);
  });

  it("is closed during the round", () => {
    assert.isTrue(refuses(start, skip));
    assert.isTrue(refuses(start, renew));
    assert.isTrue(refuses(start, remove("Star")));
  });

  it.effect("never repeats a card, nor offers Eye or Star", () =>
    Effect.gen(function* allDifferent() {
      const fates = yield* Effect.forEach(Array.range(1, 40), (seed) =>
        Run.castFate(seed)
      );

      const everyReward = Array.sort(Card.RewardSchema.literals, Order.String);

      for (const shuffled of Array.flatMap(
        fates,
        ({ rewardShuffles }) => rewardShuffles
      )) {
        assert.deepStrictEqual(Array.sort(shuffled, Order.String), everyReward);
      }
    })
  );
});
