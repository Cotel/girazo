import { readFileSync } from "node:fs";

import { Array, Option, Schema } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";

// Random turns with all 18 cards, solved in full by the C++ simulator that the
// figures in reglas-partida-completa.md come from.
const PoseSchema = Schema.Literals([
  "BlockedBefore",
  "LockedBefore",
  "Turned",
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

const ALL_ROUND = Round.TURNS + 1;

const roundOf = ({ isLast, pile, points, table }: Turn): Round.Round => {
  const turn = isLast ? Round.TURNS : 2;

  const freezes: Record<typeof PoseSchema.Type, Card.Card["maybeFreeze"]> = {
    BlockedBefore: Option.some({ through: turn }),
    LockedBefore: Option.some({ through: ALL_ROUND }),
    Turned: Option.none(),
    Upright: Option.none(),
  };

  return {
    ...Round.deal([]),
    arrivals: table.length,
    drawPile: pile,
    points,
    table: Array.map(table, ([kind, pose], index) => ({
      ...Card.arrive(kind, index),
      maybeFreeze: freezes[pose],
      upright: pose === "Upright",
    })),
    turn,
  };
};

export const simulated = Array.map(turns, (turn, index) => ({
  expected: { best: turn.best, situations: turn.situations },
  index,
  round: roundOf(turn),
}));
