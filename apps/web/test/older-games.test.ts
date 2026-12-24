import * as FileSystem from "node:fs";

import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option, Schema } from "effect";

import * as Session from "../src/session.ts";

const SeenSchema = Schema.Struct({
  deck: Schema.Array(Schema.String),
  number: Schema.Int,
  offer: Schema.Array(Schema.String),
  points: Schema.Int,
  price: Schema.Int,
  stage: Schema.String,
  table: Schema.Array(Schema.String),
});

const MomentSchema = Schema.Struct({ moves: Schema.Int, seen: SeenSchema });

/**
 * Whole games played by older code, which wrote down what it saw in the middle
 * of a turn, of a shop and at the end.
 */
const PlayedSchema = Schema.fromJsonString(
  Schema.Struct({
    /** The first six rewards of each round. */
    firsts: Schema.Array(Schema.Array(Schema.String)),
    game: Game.GameSchema,
    midShop: MomentSchema,
    midTurn: MomentSchema,
    over: MomentSchema,
  })
);

const readPlayed = (name: string) =>
  Effect.suspend(() =>
    Schema.decodeEffect(PlayedSchema)(
      FileSystem.readFileSync(
        new URL(`fixtures/${name}.json`, import.meta.url),
        "utf-8"
      )
    )
  );

const seen = ({ run }: Session.Session): typeof SeenSchema.Type => ({
  deck: run.deck,
  number: run.number,
  offer: Run.offerOf(run.stage),
  points: run.round.points,
  price: run.round.price,
  stage: run.stage._tag,
  table: Array.map(
    run.round.table,
    ({ kind, upright }) => `${kind}${upright ? "" : " (tilted)"}`
  ),
});

describe.each([
  {
    edition: "WithLocks",
    file: "game-before-passives",
    name: "the passive cards",
    rewards: Card.rewardsBeforePassives,
  },
  // It locks cards and strikes with Lightning for 7 until its last round.
  {
    edition: "WithLocks",
    file: "game-with-locks",
    name: "locks went away",
    rewards: Card.rewardsBeforePassives,
  },
  // It pays 20 twice to remove a card, and leaves three shops without one.
  {
    edition: "BeforeReturns",
    file: "game-before-rising-price",
    name: "removing got dearer each time",
    rewards: Card.RewardSchema.literals,
  },
])("a game saved before $name", ({ edition, file, rewards }) => {
  it.effect.each(["midTurn", "midShop"] as const)(
    "opens %s as it was and goes on the same to the end",
    (moment) =>
      Effect.gen(function* goesOn() {
        const played = yield* readPlayed(file);
        const { moves, seen: expected } = played[moment];

        const opened = yield* Session.resume(
          Option.some({
            game: {
              ...played.game,
              moves: Array.take(played.game.moves, moves),
            },
          })
        );

        const finished = yield* Effect.fromOption(
          Session.playAll(opened, Array.drop(played.game.moves, moves))
        );

        assert.deepStrictEqual(seen(opened), expected);
        assert.deepStrictEqual(seen(finished.session), played.over.seen);
        assert.strictEqual(finished.session.game.rewardCount, rewards.length);
        assert.strictEqual(finished.session.run.round.edition, edition);
        assert.strictEqual(finished.session.fate.removalPricing, "Fixed");
      })
  );

  it.effect("keeps its own shuffles", () =>
    Effect.gen(function* sameShuffles() {
      const played = yield* readPlayed(file);

      const { fate } = yield* Session.resume(
        Option.some({ game: played.game })
      );

      assert.deepStrictEqual(
        Array.map(fate.rewardShuffles, (kinds) => Array.take(kinds, 6)),
        played.firsts
      );

      for (const kinds of fate.rewardShuffles) {
        assert.sameMembers([...kinds], [...rewards]);
      }
    })
  );
});
