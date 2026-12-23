import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { bestTurn } from "./best-turn.ts";
import { simulated } from "./simulator-turns.ts";

/** A few turns lead to so many tables that they alone take a minute. */
const MANY = 10_000;

// A sample on every commit; all 1,000 with `bun run test:simulator`.
const shortTurns = Array.filter(
  simulated,
  ({ expected }) => expected.situations < MANY
);

const sample = [
  ...Array.take(shortTurns, 150),
  ...Array.takeRight(shortTurns, 20),
];

describe("random turns with all 20 cards", () => {
  it("give the same best score and tables as the simulator", () => {
    for (const { expected, index, round } of sample) {
      assert.deepStrictEqual(bestTurn(round), expected, `turn ${index}`);
    }
  }, 120_000);
});
