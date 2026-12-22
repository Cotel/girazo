import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { bestTurn } from "./best-turn.ts";
import { simulated } from "./simulator-turns.ts";

// A sample on every commit; all 800 with `bun run test:simulator`.
describe("random turns with all 18 cards", () => {
  it("give the same best score and tables as the simulator", () => {
    for (const { expected, index, round } of Array.take(simulated, 150)) {
      assert.deepStrictEqual(bestTurn(round), expected, `turn ${index}`);
    }
  }, 30_000);
});
