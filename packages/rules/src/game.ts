import { Array, Option, pipe, Random, Result, Schema } from "effect";
import type { Effect } from "effect";

import * as Card from "./card.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";

/** Una partida es su semilla y sus jugadas: la mesa se vuelve a calcular. */
export const GameSchema = Schema.Struct({
  moves: Schema.Array(Move.MoveSchema),
  seed: Schema.Int,
});

export type Game = typeof GameSchema.Type;

export const start = (seed: number): Game => ({ moves: [], seed });

export const shuffle = (seed: number): Effect.Effect<readonly Card.Kind[]> =>
  Random.shuffle(Card.deck).pipe(Random.withSeed(seed));

/** La mesa tras repetir las jugadas, o la primera que no era legal. */
export const replay = (
  order: readonly Card.Kind[],
  moves: readonly Move.Move[]
) => {
  const dealt: Result.Result<Round.Round, Round.Refusal> = Result.succeed(
    Round.deal(order)
  );

  return Array.reduce(moves, dealt, (current, move) =>
    pipe(
      current,
      Result.flatMap((round) => Round.play(round, move)),
      Result.map((step) => step.round)
    )
  );
};

/** Lo que solo sigue a girar una carta: se deshace junto con ella. */
const isFollowUp = Move.MoveSchema.isAnyOf(["StopStraightening", "Straighten"]);

/**
 * Quita la última activación entera, con su pago y sus efectos. Un turno
 * terminado no se deshace: enseña carta.
 */
export const undo = (game: Game): Option.Option<Game> =>
  pipe(
    Array.findLastIndex(game.moves, (move) => !isFollowUp(move)),
    Option.filter((index) => {
      const move = game.moves[index];

      return move !== undefined && !Move.MoveSchema.guards.EndTurn(move);
    }),
    Option.map((index) => ({ ...game, moves: Array.take(game.moves, index) }))
  );
