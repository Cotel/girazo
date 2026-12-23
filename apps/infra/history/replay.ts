import type * as Fate from "@girazo/rules/fate";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Equal, Option, Result } from "effect";

import * as Contract from "./contract.ts";

const between = Move.MoveSchema.isAnyOf(["AddCard", "RemoveCard"]);

const finish = (run: Run.Run, gaveUp: boolean): Contract.Results["ending"] => {
  if (Run.StageSchema.isAnyOf(["Won", "Lost"])(run.stage)) {
    return run.stage._tag;
  }

  return gaveUp ? "GaveUp" : "Incomplete";
};

export const summarize = (
  run: Run.Run,
  turns: readonly Contract.Turn[]
): Contract.Round => ({
  goal: Run.goalOf(run),
  offer: Run.StageSchema.guards.Choosing(run.stage) ? run.stage.offer : [],
  surplus: run.round.points - Run.goalOf(run),
  turns,
});

export const choice = (
  round: Contract.Round,
  move: Move.Move
): Contract.Round =>
  Move.MoveSchema.matchOrElse(
    move,
    {
      AddCard: ({ kind }) => ({ ...round, added: kind }),
      RemoveCard: ({ kind }) => ({ ...round, removed: kind }),
    },
    () => round
  );

export const results = (
  run: Run.Run,
  state: {
    readonly rounds: readonly Contract.Round[];
    readonly turns: readonly Contract.Turn[];
    readonly gaveUp: boolean;
  }
): Contract.Results => {
  const { rounds, turns, gaveUp } = state;

  const current = Run.StageSchema.guards.Playing(run.stage)
    ? Array.append(turns, {
        complete: false,
        points: run.round.points,
        price: run.round.price,
      })
    : turns;

  return {
    ending: finish(run, gaveUp),
    rounds: Array.append(rounds, summarize(run, current)),
  };
};

// Old saves include moves from earlier rule editions. Only Game.replay knows
// their compatibility exceptions. New moves must pass Run.play unmodified.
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
  const rounds: Contract.Round[] = [];
  let turns: Contract.Turn[] = [];

  for (const [index, move] of game.moves.entries()) {
    const next =
      index < legacy
        ? Game.replay(fate, Array.take(game.moves, index + 1), game)
        : Result.map(Run.play(fate, run, move), (step) => step.run);

    if (Result.isFailure(next)) {
      return Option.none<Contract.Results>();
    }

    if (between(move)) {
      rounds.push(choice(summarize(run, turns), move));
      turns = [];
    } else if (Move.MoveSchema.guards.EndTurn(move)) {
      turns.push({
        complete: true,
        points: next.success.round.points,
        price: run.round.price,
      });
    }

    run = next.success;
  }

  if (hasGivenUp && Run.StageSchema.isAnyOf(["Won", "Lost"])(run.stage)) {
    return Option.none<Contract.Results>();
  }

  return Option.some(results(run, { rounds, turns, gaveUp: hasGivenUp }));
};

export const verify = Effect.fn("History.verify")(function* verify(
  snapshot: Contract.Snapshot
) {
  if (snapshot.edition !== Contract.edition) {
    return "OtherEdition" as const;
  }

  const fate = yield* Game.castFate(snapshot.game);
  const maybeResults = reconstruct(fate, snapshot);

  return Option.exists(maybeResults, (expected) =>
    Equal.equals(expected, snapshot.results)
  )
    ? ("Verified" as const)
    : ("Invalid" as const);
});
