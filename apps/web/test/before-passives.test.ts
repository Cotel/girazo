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
 * A whole game played by the last code without passive cards, which wrote down
 * what it saw in the middle of a turn, of a shop and at the end.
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

const file = new URL("fixtures/game-before-passives.json", import.meta.url);

const readPlayed = Effect.suspend(() =>
  Schema.decodeEffect(PlayedSchema)(FileSystem.readFileSync(file, "utf-8"))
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

describe("a game saved before the passive cards", () => {
  it.effect.each(["midTurn", "midShop"] as const)(
    "opens %s as it was and goes on the same to the end",
    (moment) =>
      Effect.gen(function* goesOn() {
        const played = yield* readPlayed;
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
        assert.strictEqual(finished.session.game.rewardCount, 26);
      })
  );

  it.effect("keeps its own shuffles, without the new cards", () =>
    Effect.gen(function* sameShuffles() {
      const played = yield* readPlayed;

      const { fate } = yield* Session.resume(
        Option.some({ game: played.game })
      );

      assert.deepStrictEqual(
        Array.map(fate.rewardShuffles, (kinds) => Array.take(kinds, 6)),
        played.firsts
      );

      for (const kinds of fate.rewardShuffles) {
        assert.sameMembers([...kinds], [...Card.rewardsBeforePassives]);
      }
    })
  );
});
