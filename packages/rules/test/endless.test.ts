import { assert, describe, it } from "@effect/vitest";
import { Array, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import { tablesFrom } from "./best-turn.ts";

/** Far above any turn that ends: only a loop gets here. */
const RUNAWAY = 1000;

const loop = ["Cherry", "RedArrows", "Arch"] as const;

const strikers = ["Arch", "Arch", "RedArrows", "Lightning"] as const;

const start = (kinds: readonly Card.Kind[], points: number): Round.Round => ({
  ...Round.deal([]),
  arrivals: kinds.length,
  points,
  table: Array.map(kinds, Card.arrive),
});

const highestFrom = (table: Round.Round) => {
  let highest = table.points;

  for (const { round } of tablesFrom(table)) {
    highest = Math.max(highest, round.points);
    assert.isBelow(highest, RUNAWAY);
  }

  return highest;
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
      assert.isAbove(highestFrom(start([...loop, ...company], points)), points);
    },
    120_000
  );
});

const playAll = (
  from: Result.Result<Round.Round, Round.Refusal>,
  moves: readonly Move.Move[]
) =>
  Array.reduce(moves, from, (current, move) =>
    Result.flatMap(current, (round) =>
      Result.map(Round.play(round, move), (step) => step.round)
    )
  );

/** Laps that nobody can pay for unless each one pays for the next. */
const MANY_LAPS = 100;

// Counting every tilt instead of every card, Lightning would score 4 more in
// each lap of two Bows and Flame, just what the lap goes up by.
describe("Two Bows, Flame and Lightning", () => {
  it.each<{ company: readonly Card.Kind[]; points: number }>([
    { company: [], points: 60 },
    { company: ["Star"], points: 60 },
    { company: ["Cherry"], points: 40 },
    { company: ["Spark"], points: 30 },
  ])(
    "always end their turn with $company and $points points",
    ({ company, points }) => {
      assert.isAbove(
        highestFrom(start([...strikers, ...company], points)),
        points
      );
    },
    120_000
  );

  it("cannot go round for ever", () => {
    const [one, other, flame, lightning] = [
      Card.IdSchema.make(0),
      Card.IdSchema.make(1),
      Card.IdSchema.make(2),
      Card.IdSchema.make(3),
    ];

    const { Aim, Straighten, Turn } = Move.MoveSchema.cases;

    const strike = Turn.make({ card: lightning });

    const bow = (card: Card.Id, target: Card.Id) => [
      Turn.make({ card }),
      Aim.make({ target }),
    ];

    const lap = [
      Turn.make({ card: flame }),
      Straighten.make({ payWith: [], target: one }),
      Straighten.make({ payWith: [], target: other }),
      ...bow(one, lightning),
      strike,
      ...bow(other, flame),
    ];

    const ready = playAll(Result.succeed(start(strikers, 60)), [
      strike,
      ...bow(one, lightning),
      strike,
      ...bow(other, lightning),
      strike,
    ]);

    assert.isTrue(Result.isSuccess(playAll(ready, lap)));
    assert.isTrue(
      Result.isFailure(
        playAll(ready, Array.flatten(Array.replicate(lap, MANY_LAPS)))
      )
    );
  });
});
