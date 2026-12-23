import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { bestScore } from "./best-score.ts";
import { deals } from "./python-deals.ts";

// A sample on every commit; all 400 with `bun run test:python`.
describe("the best score of each deal", () => {
  it.each([
    ...Array.take(deals, 8),
    ...deals.slice(358, 360),
    ...Array.takeRight(deals, 2),
  ])(
    "matches the Python simulator (deal $seed)",
    ({ best, order }) => {
      assert.strictEqual(bestScore(order), best);
    },
    30_000
  );
});
