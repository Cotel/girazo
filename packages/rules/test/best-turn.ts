import { Result } from "effect";

import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import { isMidway, movesFrom } from "./best-score.ts";
import { turnFrontier } from "./turn-frontier.ts";

const after = (round: Round.Round, move: Move.Move) =>
  Result.getOrThrow(Round.play(round, move)).round;

/**
 * Walks a whole turn.
 *
 * @yields {{ isRepeated: boolean, round: Round.Round }} every distinct table, with the most points it is reached with. One comes up again if Lightning would score something else on it.
 */
export const tablesFrom = function* tablesFrom(start: Round.Round) {
  const frontier = turnFrontier(start);

  frontier.keep(start);

  for (const visited of frontier.visit()) {
    yield visited;

    const { round } = visited;

    for (const move of movesFrom(round)) {
      if (!Move.MoveSchema.guards.EndTurn(move)) {
        frontier.keep(after(round, move));
      }
    }
  }
};

/**
 * The best score of a turn knowing the deck, and how many distinct tables it
 * gives.
 */
export const bestTurn = (start: Round.Round) => {
  let best = Number.NEGATIVE_INFINITY;
  let situations = 0;

  for (const { isRepeated, round } of tablesFrom(start)) {
    if (!isMidway(round.phase)) {
      const ended = after(round, Move.MoveSchema.cases.EndTurn.make({}));

      best = Math.max(best, ended.points);
      situations += isRepeated ? 0 : 1;
    }
  }

  return { best, situations };
};
