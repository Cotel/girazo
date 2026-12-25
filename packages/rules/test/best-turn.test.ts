import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";
import { bestTurn } from "./best-turn.ts";

const kinds = ["RedArrows", "Arch", "Top", "Lantern", "Yoyo"] as const;

// Flame straightens Bow and Top one after the other, and Top only scores once
// both are chosen: a search that forgets it halfway falls short.
describe("the best turn", () => {
  it("counts what the first card chosen is still to score", () => {
    const { best } = bestTurn({
      ...Round.deal([]),
      arrivals: kinds.length,
      points: 30,
      table: Array.map(kinds, Card.arrive),
      turn: Round.TURNS,
    });

    assert.strictEqual(best, 94);
  });
});
