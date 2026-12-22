import { Result } from "effect";

import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import {
  isMidway,
  emptyFrontier,
  distinctMovesFrom,
  rankOf,
} from "./best-score.ts";

const after = (round: Round.Round, move: Move.Move) =>
  Result.getOrThrow(Round.play(round, move)).round;

/**
 * The best score of a turn knowing the deck, and how many distinct tables it
 * gives.
 */
export const bestTurn = (start: Round.Round) => {
  const frontier = emptyFrontier();

  let best = Number.NEGATIVE_INFINITY;
  let situations = 0;

  frontier.keep(start, rankOf(start));

  for (const round of frontier.visit()) {
    if (!isMidway(round.phase)) {
      const ended = after(round, Move.MoveSchema.cases.EndTurn.make({}));

      best = Math.max(best, ended.points);
      situations += 1;
    }

    for (const move of distinctMovesFrom(round)) {
      if (!Move.MoveSchema.guards.EndTurn(move)) {
        const next = after(round, move);

        frontier.keep(next, rankOf(next));
      }
    }
  }

  return { best, situations };
};
