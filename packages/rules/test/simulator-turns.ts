import { readFileSync } from "node:fs";

import { Array, Option, Schema } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";

// Turnos al azar con las 18 cartas, resueltos enteros por el simulador en C++
// del que salen las cifras de reglas-partida-completa.md.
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
    BlockedBefore: Option.some({ since: turn - 1, through: turn }),
    LockedBefore: Option.some({ since: turn - 1, through: ALL_ROUND }),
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
