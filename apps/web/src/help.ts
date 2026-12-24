import type * as Fate from "@girazo/rules/fate";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array } from "effect";

import type { Catalog, HelpScope } from "./language/en.ts";

/** The signs help explains, in the order it shows them. */
const signs = [
  "Turn",
  "Straighten",
  "Upright",
  "Purse",
  "Freeze",
  "Lock",
  "Place",
  "PlaceTurned",
  "Remove",
  "Clone",
  "Ephemeral",
  "Pile",
] as const;

/** The first deck and what is offered later: no other card comes up. */
const scopeOf = (fate: Fate.Fate): HelpScope => {
  const offered = Array.flatten(fate.rewardShuffles);

  return {
    canBring: (kind) =>
      Array.contains(fate.starterDeck, kind) || Array.contains(offered, kind),
    canSkipCard: Run.canSkipCard(fate),
    doublesReturns: Round.doublesReturns(fate),
    hasLocks: Round.hasLocks(fate),
    removalPricing: fate.removalPricing,
  };
};

/** What help says of a game: an older one keeps its cards and its rules. */
export const of = ({ help }: Catalog, fate: Fate.Fate) => {
  const scope = scopeOf(fate);

  return {
    rules: help.rules(scope),
    signs: Array.filter(signs, (name) => scope.hasLocks || name !== "Lock"),
  };
};
