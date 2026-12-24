import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";

import type { Piece } from "../art/piece.ts";
import type { Catalog } from "./en.ts";

/** What is written about a card, apart from its name and its choices. */
export interface CardWords {
  /** Under the drawing. */
  readonly caption: readonly (readonly Piece[])[];
  /** What it does when tilted, if it only scores. Split into lines. */
  readonly gain: readonly string[];
  /** The small print. */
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
    gain: cards.gains[kind] ?? [],
    note: cards.notes[kind],
  };

  const beforeReturns = Round.doublesReturns(rules)
    ? undefined
    : cards.beforeReturns[kind];

  const withLocks = Round.hasLocks(rules) ? cards.withLocks[kind] : undefined;

  return { ...today, ...beforeReturns, ...withLocks };
};
