import { readFileSync } from "node:fs";

import { Array, Option, Schema } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";

// Random turns with all 20 cards, solved in full by the C++ simulator that the
// figures in reglas-partida-completa.md come from.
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

const file = new URL("fixtures/simulator-turns.json", import.meta.url);

const turns = Schema.decodeSync(
  Schema.fromJsonString(Schema.Array(TurnSchema))
)(readFileSync(file, "utf-8"));

const roundOf = ({ isLast, pile, points, table }: Turn): Round.Round => {
  const turn = isLast ? Round.TURNS : 2;

  return {
    ...Round.deal([]),
    arrivals: table.length,
    drawPile: pile,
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

export const simulated = Array.map(turns, (turn, index) => ({
  expected: { best: turn.best, situations: turn.situations },
  index,
  round: roundOf(turn),
}));
