import { Array, Option, pipe, Result, Schema } from "effect";

import * as Card from "./card.ts";
import type * as Fate from "./fate.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";
import * as Run from "./run.ts";

export const GameSchema = Schema.Struct({
  /** Only the moves already played before the scoring change keep their old effects. */
  historicalMoves: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
  ),
  moves: Schema.Array(Move.MoveSchema),
  /** Saves without this field shuffled the original twelve rewards. */
  rewardCount: Schema.optionalKey(
    Schema.Literal(Card.RewardSchema.literals.length)
  ),
  seed: Schema.Int,
});

export type Game = typeof GameSchema.Type;

export const start = (seed: number): Game => ({
  moves: [],
  rewardCount: Card.RewardSchema.literals.length,
  seed,
});

export const castFate = ({ rewardCount, seed }: Game) =>
  Run.castFate(
    seed,
    rewardCount === undefined
      ? Card.originalRewards
      : Card.RewardSchema.literals
  );

/** These only ever follow a turned card, so they are undone with it. */
const isFollowUp = Move.MoveSchema.isAnyOf([
  "Aim",
  "StopStraightening",
  "Straighten",
]);

/**
 * Games saved under older rules do not say they stopped straightening when
 * nothing else could be paid for then, even if it can be now.
 */
const stopChoosing = (run: Run.Run): Run.Run => ({
  ...run,
  round: Round.stopChoosing(run.round),
});

/** What a game saved under older rules may say of a Bow just tilted. */
const isOldBowMove = Move.MoveSchema.isAnyOf([
  "StopStraightening",
  "Straighten",
]);

/**
 * Bow used to pay the shared price by tilting other cards, and could straighten
 * another Bow. Games saved then keep the table and the points they had.
 */
const replayOldBow = (
  { phase, price, table }: Round.Round,
  move: Move.Move
): Option.Option<Pick<Round.Round, "price" | "table">> => {
  const isAfterBow =
    !Round.PhaseSchema.guards.Straightening(phase) &&
    Array.some(table, ({ kind, upright }) => kind === "Arch" && !upright);

  if (!isAfterBow || !isOldBowMove(move)) {
    return Option.none();
  }

  if (Move.MoveSchema.guards.StopStraightening(move)) {
    return Option.some({ price, table });
  }

  const { payWith, target } = move;

  const paid = Array.map(table, (card) => ({
    ...card,
    upright:
      card.id === target || (card.upright && !Array.contains(payWith, card.id)),
  }));

  return payWith.length === price
    ? Option.some({ price: price + 1, table: paid })
    : Option.none();
};

/** Fails with the refusal of the first illegal move. */
export const replay = (
  fate: Fate.Fate,
  moves: readonly Move.Move[],
  historicalMoves = 0
) => {
  const started: Result.Result<Run.Run, Run.Refusal> = Result.succeed(
    Run.start(fate)
  );

  const replayed = Array.reduce(moves, started, (current, move, index) =>
    pipe(
      current,
      Result.map((run) => (isFollowUp(move) ? run : stopChoosing(run))),
      Result.flatMap((run) =>
        Option.match(replayOldBow(run.round, move), {
          onNone: () =>
            Result.map(
              Run.play(fate, run, move, index < historicalMoves),
              (step) => step.run
            ),
          onSome: (changes) =>
            Result.succeed(
              stopChoosing({ ...run, round: { ...run.round, ...changes } })
            ),
        })
      )
    )
  );

  return Result.map(replayed, stopChoosing);
};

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

    const run = yield* Result.getSuccess(
      replay(fate, moves, game.historicalMoves)
    );

    const undone = yield* Result.getSuccess(
      replay(fate, game.moves, game.historicalMoves)
    );

    const shortened =
      game.historicalMoves === undefined
        ? game
        : { ...game, historicalMoves: Math.min(game.historicalMoves, index) };

    const hasSeenCards =
      run.round.drawPile.length !== undone.round.drawPile.length;

    return yield* hasSeenCards
      ? Option.none()
      : Option.some({ game: { ...shortened, moves }, run });
  });
