import { Array, Option, pipe, Result, Schema } from "effect";

import type * as Fate from "./fate.ts";
import * as Move from "./move.ts";
import * as Run from "./run.ts";

/** A game is its seed and its moves: the table is always recomputed. */
export const GameSchema = Schema.Struct({
  moves: Schema.Array(Move.MoveSchema),
  seed: Schema.Int,
});

export type Game = typeof GameSchema.Type;

export const start = (seed: number): Game => ({ moves: [], seed });

/** Fails with the refusal of the first illegal move. */
export const replay = (fate: Fate.Fate, moves: readonly Move.Move[]) => {
  const started: Result.Result<Run.Run, Run.Refusal> = Result.succeed(
    Run.start(fate)
  );

  return Array.reduce(moves, started, (current, move) =>
    pipe(
      current,
      Result.flatMap((run) => Run.play(fate, run, move)),
      Result.map((step) => step.run)
    )
  );
};

/** These only ever follow a turned card, so they are undone with it. */
const isFollowUp = Move.MoveSchema.isAnyOf([
  "Aim",
  "StopStraightening",
  "Straighten",
]);

/** These moves reveal cards, so they cannot be undone. */
const isFinal = Move.MoveSchema.isAnyOf(["AddCard", "EndTurn", "RemoveCard"]);

/**
 * Takes back the whole last activation. Whatever revealed a card stays: ending
 * the turn, Cloud, or paying for Rain.
 */
export const undo = (
  fate: Fate.Fate,
  game: Game
): Option.Option<{ readonly game: Game; readonly run: Run.Run }> =>
  Option.gen(function* undoLastActivation() {
    const index = yield* Array.findLastIndex(
      game.moves,
      (move) => !isFollowUp(move)
    );

    yield* Option.filter(
      Array.get(game.moves, index),
      (move) => !isFinal(move)
    );

    const moves = Array.take(game.moves, index);
    const run = yield* Result.getSuccess(replay(fate, moves));
    const undone = yield* Result.getSuccess(replay(fate, game.moves));

    const hasSeenCards =
      run.round.drawPile.length !== undone.round.drawPile.length;

    return yield* hasSeenCards
      ? Option.none()
      : Option.some({ game: { ...game, moves }, run });
  });
