import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";

import type { Piece } from "../art/piece.ts";
import type { Catalog } from "./en.ts";

/** What is written about a card, apart from its name and its options. */
export interface CardWords {
  /** Under the drawing. */
  readonly caption: readonly (readonly Piece[])[];
  /** What tapping it takes, up to the colon. */
  readonly cost: string;
  /** What tapping it does. Empty if it has options: each says its own. */
  readonly effect: string;
  /** What it does at another time. */
  readonly note: string;
}

/** A game keeps the words of its rules until it ends. */
export const of = (
  { cards }: Catalog,
  kind: Card.Kind,
  rules: Pick<Round.Round, "edition">
): CardWords => {
  const today: CardWords = {
    caption: cards.captions[kind],
    cost: cards.costs[kind] ?? cards.tap(cards.names[kind]),
    effect: cards.effects[kind] ?? "",
    note: cards.notes[kind] ?? "",
  };

  const beforeTopItself = Round.topCountsItself(rules)
    ? undefined
    : cards.beforeTopItself[kind];

  const beforeReturns = Round.scoresAtEnd(rules)
    ? undefined
    : cards.beforeReturns[kind];

  const withLocks = Round.hasLocks(rules) ? cards.withLocks[kind] : undefined;

  return { ...today, ...beforeTopItself, ...beforeReturns, ...withLocks };
};
