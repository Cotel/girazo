import { Array, Option, pipe, Result, Schema } from "effect";

import type * as Fate from "./fate.ts";
import * as Move from "./move.ts";
import * as Run from "./run.ts";

/** Una partida es su semilla y sus jugadas: la mesa se vuelve a calcular. */
export const GameSchema = Schema.Struct({
  moves: Schema.Array(Move.MoveSchema),
  seed: Schema.Int,
});

export type Game = typeof GameSchema.Type;

export const start = (seed: number): Game => ({ moves: [], seed });

/** La partida tras repetir las jugadas, o la primera que no era legal. */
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

/** Lo que solo sigue a girar una carta: se deshace junto con ella. */
const isFollowUp = Move.MoveSchema.isAnyOf([
  "Aim",
  "StopStraightening",
  "Straighten",
]);

/** Tras estas jugadas se ven cartas que antes no se veían. */
const isFinal = Move.MoveSchema.isAnyOf(["AddCard", "EndTurn", "RemoveCard"]);

/**
 * Quita la última activación entera, con su pago y sus efectos. No se deshace
 * lo que ha enseñado carta: acabar el turno, Nube o el pago de Lluvia.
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
