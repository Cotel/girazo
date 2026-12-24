import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import { Array, Schema } from "effect";

export const path = "/api/games";
export const maxBytes = 48 * 1024;
export const edition = 4;

export const SaveSchema = Schema.Struct({
  game: Game.GameSchema,
  hasGivenUp: Schema.optionalKey(Schema.Boolean),
});

export type Save = typeof SaveSchema.Type;

const TurnSchema = Schema.Struct({
  complete: Schema.Boolean,
  points: Schema.Int,
  price: Schema.Int,
});

export type Turn = typeof TurnSchema.Type;

// Only rounds that ended in the shop carry it, so what edition 1 sent, and what
// its open tabs still send, keeps its exact shape.
const ShopSchema = Schema.Struct({
  /** The offers paid to go away, in order. The last one shown is `offer`. */
  discarded: Schema.Array(
    Schema.Array(Card.RewardSchema).check(Schema.isMaxLength(3))
  ).check(Schema.isMaxLength(16)),
  spent: Schema.Int,
});

const RoundSchema = Schema.Struct({
  added: Schema.optionalKey(Card.RewardSchema),
  goal: Schema.Int,
  offer: Schema.Array(Card.RewardSchema).check(Schema.isMaxLength(3)),
  removed: Schema.optionalKey(Card.KindSchema),
  shop: Schema.optionalKey(ShopSchema),
  /** It went on without taking a card. */
  skipped: Schema.optionalKey(Schema.Literal(true)),
  surplus: Schema.Int,
  turns: Schema.Array(TurnSchema).check(Schema.isMaxLength(4)),
});

export type Round = typeof RoundSchema.Type;

export const ResultsSchema = Schema.Struct({
  ending: Schema.Literals(["Won", "Lost", "GaveUp", "Incomplete"]),
  rounds: Schema.Array(RoundSchema).check(Schema.isMaxLength(8)),
});

export type Results = typeof ResultsSchema.Type;

const IdentitySchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID(4)),
  marked: Schema.Boolean,
  revision: Schema.Int.check(Schema.isGreaterThan(0)),
});

export const decodeIdentity = Schema.decodeUnknownOption(
  Schema.fromJsonString(IdentitySchema)
);

export const SnapshotSchema = Schema.Struct({
  ...IdentitySchema.fields,
  ...SaveSchema.fields,
  edition: Schema.Int.check(Schema.isGreaterThan(0)),
  results: ResultsSchema,
}).check(
  Schema.makeFilter(
    ({ game }) =>
      game.seed > 0 &&
      game.seed < 2 ** 31 &&
      game.moves.length <= 1024 &&
      (game.movesBeforeBubble ?? 0) <= game.moves.length &&
      (game.movesBeforeLocks ?? 0) <= game.moves.length &&
      (game.historicalMoves ?? 0) <= game.moves.length &&
      Array.every(
        game.moves,
        (move) =>
          !Move.MoveSchema.guards.Straighten(move) || move.payWith.length <= 32
      )
  )
);

export type Snapshot = typeof SnapshotSchema.Type;

export const decode = Schema.decodeUnknownOption(
  Schema.fromJsonString(SnapshotSchema),
  { onExcessProperty: "error" }
);
