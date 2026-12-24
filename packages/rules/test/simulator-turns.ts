import { readFileSync } from "node:fs";

import { Array, Option, Schema } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";

// Random turns solved in full by the C++ simulator that the figures in
// reglas-partida-completa.md come from.
const PoseSchema = Schema.Literals([
  "Frozen",
  "FrozenLocked",
  "FrozenLockedUpright",
  "FrozenUpright",
  "Locked",
  "LockedUpright",
  "Turned",
  "Upright",
]);

type Pose = typeof PoseSchema.Type;

const isIn = (poses: readonly Pose[]) => (pose: Pose) =>
  Array.contains(poses, pose);

const isFrozen = isIn([
  "Frozen",
  "FrozenLocked",
  "FrozenLockedUpright",
  "FrozenUpright",
]);

const isLocked = isIn([
  "FrozenLocked",
  "FrozenLockedUpright",
  "Locked",
  "LockedUpright",
]);

const isUpright = isIn([
  "FrozenLockedUpright",
  "FrozenUpright",
  "LockedUpright",
  "Upright",
]);

const TurnSchema = Schema.Struct({
  best: Schema.Int,
  isLast: Schema.Boolean,
  pile: Schema.Array(Card.KindSchema),
  points: Schema.Int,
  situations: Schema.Int,
  table: Schema.Array(Schema.Tuple([Card.KindSchema, PoseSchema])),
});

type Turn = typeof TurnSchema.Type;

const read = (name: string) =>
  Schema.decodeSync(Schema.fromJsonString(Schema.Array(TurnSchema)))(
    readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), "utf-8")
  );

const roundOf = (
  { isLast, pile, points, table }: Turn,
  edition: Round.Edition
): Round.Round => {
  const turn = isLast ? Round.TURNS : 2;

  return {
    ...Round.deal([]),
    arrivals: table.length,
    drawPile: pile,
    edition,
    points,
    table: Array.map(table, ([kind, pose], index) => ({
      ...Card.arrive(kind, index),
      isLocked: isLocked(pose),
      // Frozen in an earlier turn: it thaws when this one ends.
      maybeFreeze: isFrozen(pose)
        ? Option.some({ through: turn })
        : Option.none(),
      upright: isUpright(pose),
    })),
    turn,
  };
};

const solved = (name: string, edition: Round.Edition) =>
  Array.map(read(name), (turn, index) => ({
    expected: { best: turn.best, situations: turn.situations },
    index,
    round: roundOf(turn, edition),
  }));

/** With the 20 cards there were before Bubble, which saved games still repeat. */
export const simulated = solved("simulator-turns", "BeforeBubble");

/** With the 28 cards there were before the passive ones, and with locks. */
export const simulatedWithLocks = solved("bubble-turns", "WithLocks");
