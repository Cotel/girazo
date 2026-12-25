import { assert, describe, it } from "@effect/vitest";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";
import { checkEveryCard } from "./turn-promises.ts";
import { multipliers } from "./turn-scenes.ts";
import { shareOf } from "./turn-steps.ts";

// Each edition a game can still be played with, and each part, has its own
// file: so they run at the same time.
describe("every turn ends, because", () => {
  checkEveryCard("Current");

  it("what Cherry adds to Lightning is less than the payments take", () => {
    assert.isBelow(shareOf(multipliers()), 2);
  });

  // A new field may change what a move does: vary it in these checks, then
  // add it here.
  it("rounds and cards have no field that these checks leave out", () => {
    assert.sameMembers(Object.keys(Round.RoundSchema.fields), [
      "arrivals",
      "drawPile",
      "edition",
      "maybeActivation",
      "multiplier",
      "phase",
      "points",
      "price",
      "table",
      "turn",
      "turnedCards",
    ]);

    assert.sameMembers(Object.keys(Card.CardSchema.fields), [
      "id",
      "isEphemeral",
      "isLocked",
      "kind",
      "maybeFreeze",
      "upright",
    ]);
  });
});
