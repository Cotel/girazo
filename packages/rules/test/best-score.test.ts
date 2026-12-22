import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { bestScore } from "./best-score.ts";
import { deals } from "./python-deals.ts";

// Una muestra en cada commit; los 300 con `bun run test:python`.
describe("el máximo de cada reparto", () => {
  it.each(Array.take(deals, 8))(
    "coincide con el simulador en Python (reparto $seed)",
    ({ best, order }) => {
      assert.strictEqual(bestScore(order), best);
    },
    30_000
  );
});
