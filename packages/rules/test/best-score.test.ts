import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { bestScore } from "./best-score.ts";
import { deals, edition } from "./python-deals.ts";

// A sample on every commit; every deal with `bun run test:python`. Those from
// 400 on always bring Spider and GreenArrows: locks and ice in the same round.
describe("the best score of each deal", () => {
  it.each([
    ...Array.take(deals, 8),
    ...deals.slice(358, 360),
    ...deals.slice(398, 400),
    ...Array.filter(deals, ({ seed }) => seed === 404),
  ])(
    "matches the Python simulator (deal $seed)",
    ({ best, order }) => {
      assert.strictEqual(bestScore(order, edition), best);
    },
    120_000
  );
});
