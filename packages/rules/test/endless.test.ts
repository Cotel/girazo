import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";
import { tablesFrom } from "./best-turn.ts";

/** Far above any turn that ends: only a loop gets here. */
const RUNAWAY = 1000;

const loop = ["Cherry", "RedArrows", "Arch"] as const;

const start = (company: readonly Card.Kind[], points: number): Round.Round => {
  const kinds = [...loop, ...company];

  return {
    ...Round.deal([]),
    arrivals: kinds.length,
    points,
    table: Array.map(kinds, Card.arrive),
  };
};

// Bow untaps Flame, and Flame untaps Bow and Cherry. With no limit to what
// Cherry piles up, each lap pays for the next one from 30 points on.
describe("Bow, Flame and Cherry", () => {
  it.each<{ company: readonly Card.Kind[]; points: number }>([
    { company: ["Flower", "Star", "Star"], points: 30 },
    { company: ["Flower", "Star", "Star"], points: 60 },
    { company: ["GreenArrows", "Flower"], points: 40 },
    { company: ["Cherry", "Flower", "Star"], points: 40 },
    { company: ["Mountain", "Eye", "Wave"], points: 60 },
    { company: ["Yoyo", "Yoyo", "Bell"], points: 30 },
    { company: ["Yoyo", "Lantern", "Igloo"], points: 30 },
  ])(
    "always end their turn with $company and $points points",
    ({ company, points }) => {
      let highest = points;

      for (const round of tablesFrom(start(company, points))) {
        highest = Math.max(highest, round.points);
        assert.isBelow(highest, RUNAWAY);
      }

      assert.isAbove(highest, points);
    },
    120_000
  );
});
