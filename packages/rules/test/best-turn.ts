import { Array, Option, Order, pipe, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import { movesFrom } from "./best-score.ts";

const after = (round: Round.Round, move: Move.Move) =>
  Result.getOrThrow(Round.play(round, move)).round;

const isMidway = Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"]);

const poseOf = (round: Round.Round, card: Card.Card) => {
  if (card.upright) {
    return "u";
  }

  if (!Card.isFrozen(card, round.turn)) {
    return "t";
  }

  return card.isClone
    ? "b"
    : Option.match(card.maybeFreeze, {
        onNone: () => "t",
        onSome: ({ through }) => `b${through}`,
      });
};

// Like the simulator: two tables with the same cards in another order are one.
const keyOf = (round: Round.Round) => {
  const cards = pipe(
    round.table,
    Array.map(
      (card) => `${card.kind}${poseOf(round, card)}${card.isClone ? "*" : ""}`
    ),
    Array.sortWith((text) => text, Order.String)
  );

  return `${round.price}${round.isDoubling}${round.drawPile.length}${Array.join(cards, " ")}`;
};

/**
 * The best score of a turn knowing the deck, and how many distinct tables it
 * gives.
 */
export const bestTurn = (start: Round.Round) => {
  const seen = new Map<string, Round.Round>([[keyOf(start), start]]);
  const pending = [start];

  const visit = (round: Round.Round) => {
    if (isMidway(round.phase)) {
      for (const move of movesFrom(round)) {
        visit(after(round, move));
      }

      return;
    }

    if (Round.PhaseSchema.guards.Playing(round.phase)) {
      const key = keyOf(round);

      if ((seen.get(key)?.points ?? Number.NEGATIVE_INFINITY) < round.points) {
        seen.set(key, round);
        pending.push(round);
      }
    }
  };

  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    for (const move of movesFrom(next)) {
      if (!Move.MoveSchema.guards.EndTurn(move)) {
        visit(after(next, move));
      }
    }
  }

  const totals = Array.map([...seen.values()], (round) => {
    const ended = after(round, Move.MoveSchema.cases.EndTurn.make({}));

    return ended.points;
  });

  return { best: Math.max(...totals), situations: seen.size };
};
