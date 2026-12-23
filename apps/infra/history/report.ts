import * as Card from "@girazo/rules/card";
import type * as Game from "@girazo/rules/game";
import { Array, Schema } from "effect";

import * as Contract from "./contract.ts";

export const RowSchema = Schema.Union([
  Schema.Struct({
    ...Contract.SnapshotSchema.fields,
    day: Schema.String,
    verification: Schema.Literals(["Verified", "OtherEdition"]),
  }),
  Schema.Struct({
    day: Schema.String,
    marked: Schema.optionalKey(Schema.Boolean),
    verification: Schema.Literal("Invalid"),
    reason: Schema.Literals([
      "IllegalPlay",
      "ResultMismatch",
      "MalformedSnapshot",
    ]),
  }),
]);

export type Row = typeof RowSchema.Type;

const usesOlderRules = (game: Game.Game) =>
  game.rewardCount !== Card.RewardSchema.literals.length ||
  (game.historicalMoves ?? 0) > 0 ||
  (game.movesBeforeLocks ?? 0) > 0 ||
  (game.movesBeforeBubble ?? 0) > 0;

export const classify = (games: readonly Row[]) => {
  const readable = Array.filter(
    games,
    (game) => game.verification !== "Invalid"
  );

  const checked = Array.filter(
    readable,
    (game) => game.verification === "Verified"
  );

  const verified = Array.filter(checked, (game) => !usesOlderRules(game.game));

  const invalid = Array.filter(
    games,
    (game) => game.verification === "Invalid"
  ).length;

  return {
    invalid,
    otherEdition: games.length - checked.length - invalid,
    legacy: checked.length - verified.length,
    verified,
  };
};
