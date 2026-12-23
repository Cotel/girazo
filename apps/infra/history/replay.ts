import type * as Fate from "@girazo/rules/fate";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Equal, Option, Result } from "effect";

import * as Contract from "./contract.ts";

const between = Move.MoveSchema.isAnyOf(["AddCard", "RemoveCard"]);

const choice = (round: Contract.Round, move: Move.Move): Contract.Round =>
  Move.MoveSchema.matchOrElse(
    move,
    {
      AddCard: ({ kind }) => ({ ...round, added: kind }),
      RemoveCard: ({ kind }) => ({ ...round, removed: kind }),
    },
    () => round
  );

const summarize = (
  run: Run.Run,
  rounds: readonly Contract.Round[],
  turns: readonly Contract.Turn[]
): Contract.Results => {
  const { stage, round } = run;
  const goal = Run.goalOf(run);

  return {
    ending: Run.StageSchema.isAnyOf(["Won", "Lost"])(stage)
      ? stage._tag
      : "Incomplete",
    rounds: Array.append(rounds, {
      goal,
      offer: Run.StageSchema.guards.Choosing(stage) ? stage.offer : [],
      surplus: round.points - goal,
      turns: Run.StageSchema.guards.Playing(stage)
        ? Array.append(turns, {
            complete: false,
            points: round.points,
            price: round.price,
          })
        : turns,
    }),
  };
};

// The browser already has the next board. Replaying a whole game on every
// action would do the same work again on the rendering thread.
export const advance = (
  previous: Contract.Results,
  run: Run.Run,
  maybeMove: Option.Option<Move.Move>
) => {
  const last = previous.rounds.at(-1);

  if (!last) {
    return summarize(run, [], []);
  }

  const rounds = Array.dropRight(previous.rounds, 1);

  if (Option.isSome(maybeMove) && between(maybeMove.value)) {
    return summarize(
      run,
      Array.append(rounds, choice(last, maybeMove.value)),
      []
    );
  }

  const turns = Array.filter(last.turns, (turn) => turn.complete);

  if (Option.exists(maybeMove, Move.MoveSchema.guards.EndTurn)) {
    turns.push({
      complete: true,
      points: run.round.points,
      price: last.turns.at(-1)?.price ?? 1,
    });
  }

  return summarize(run, rounds, turns);
};

export const giveUp = (results: Contract.Results): Contract.Results => ({
  ...results,
  ending: "GaveUp",
});

export const reconstruct = (
  fate: Fate.Fate,
  { game, hasGivenUp = false }: Contract.Save
) => {
  const legacy = Math.max(
    game.historicalMoves ?? 0,
    game.movesBeforeBubble ?? 0,
    game.movesBeforeLocks ?? 0
  );

  let run = Run.start(fate);
  let results = summarize(run, [], []);

  for (const [index, move] of game.moves.entries()) {
    // Compatibility exceptions (notably old Bow payments) must never be
    // applied to newly played moves.
    const next =
      index < legacy
        ? Game.replayMove(fate, run, { move, index, older: game })
        : Result.map(Run.play(fate, run, move), (step) => step.run);

    if (Result.isFailure(next)) {
      return Option.none<Contract.Results>();
    }

    run =
      index + 1 === legacy ? Game.resumeCurrent(next.success) : next.success;
    results = advance(results, run, Option.some(move));
  }

  if (hasGivenUp && Run.StageSchema.isAnyOf(["Won", "Lost"])(run.stage)) {
    return Option.none<Contract.Results>();
  }

  return Option.some(hasGivenUp ? giveUp(results) : results);
};

export const verify = Effect.fn("History.verify")(function* verify(
  snapshot: Contract.Snapshot
) {
  if (snapshot.edition !== Contract.edition) {
    return { verification: "OtherEdition" } as const;
  }

  const fate = yield* Game.castFate(snapshot.game);
  const maybeResults = reconstruct(fate, snapshot);

  if (Option.isNone(maybeResults)) {
    return { verification: "Invalid", reason: "IllegalPlay" } as const;
  }

  return Equal.equals(maybeResults.value, snapshot.results)
    ? ({ verification: "Verified" } as const)
    : ({ verification: "Invalid", reason: "ResultMismatch" } as const);
});
