import { readFileSync } from "node:fs";

import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Result, Schema } from "effect";

import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import { bestTurn } from "./best-turn.ts";
import { simulated, simulatedWithLocks } from "./simulator-turns.ts";

/** A few turns lead to so many tables that they alone take a minute. */
const MANY = 10_000;

// A sample on every commit. The two simulator scripts cover the rest.
const shortTurns = Array.filter(
  simulated,
  ({ expected }) => expected.situations < MANY
);

const sample = [
  ...Array.take(shortTurns, 150),
  ...Array.takeRight(shortTurns, 20),
];

describe("random turns with all 20 cards", () => {
  it("reaches 59 points on turn 527 along the simulator's legal path", () => {
    const file = new URL("fixtures/turn-527.json", import.meta.url);

    const moves = Schema.decodeSync(
      Schema.fromJsonString(Schema.Array(Move.MoveSchema))
    )(readFileSync(file, "utf-8"));

    const { round } = Option.getOrThrow(Array.get(simulated, 527));

    const played = Array.reduce(
      moves,
      round,
      (before, move) => Result.getOrThrow(Round.play(before, move)).round
    );

    assert.strictEqual(played.points, 59);
  });

  it("give the same best score and tables as the simulator", () => {
    for (const { expected, index, round } of sample) {
      assert.deepStrictEqual(bestTurn(round), expected, `turn ${index}`);
    }
  }, 120_000);
});

describe("random turns with 28 cards", () => {
  it("give the same best score and tables as the simulator", () => {
    for (const { expected, index, round } of Array.take(
      simulatedWithLocks,
      120
    )) {
      assert.deepStrictEqual(bestTurn(round), expected, `turn ${index}`);
    }
  }, 120_000);
});
