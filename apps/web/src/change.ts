import * as Run from "@girazo/rules/run";
import { Equal } from "effect";

import type { View } from "./view.ts";

export interface Change {
  readonly after: View;
  readonly before: View;
}

const movesOf = ({ session }: View) => session.game.moves;

export const isNewRound = ({ after, before }: Change) =>
  after.session.game.seed !== before.session.game.seed ||
  after.session.run.number !== before.session.run.number;

/** Buying in the shop changes nothing on the table. */
export const staysBetweenRounds = ({ after, before }: Change) =>
  Run.isBetweenRounds(before.session.run.stage) &&
  Run.isBetweenRounds(after.session.run.stage);

/**
 * Other cards in the same shop. Compared by kind: buying or undoing may make
 * the list again with the same cards.
 */
export const isNewOffer = (before: Run.Run, after: Run.Run) =>
  before.number === after.number &&
  !Equal.equals(Run.offerOf(before.stage), Run.offerOf(after.stage));

export const goesBack = ({ after, before }: Change) =>
  movesOf(after).length < movesOf(before).length;

export const goesOn = ({ after, before }: Change) =>
  movesOf(after).length > movesOf(before).length;
