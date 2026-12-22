import type { View } from "./view.ts";

/** De una pantalla a la siguiente. */
export interface Change {
  readonly after: View;
  readonly before: View;
}

const movesOf = ({ session }: View) => session.game.moves;

export const isNewRound = ({ after, before }: Change) =>
  after.session.game.seed !== before.session.game.seed ||
  after.session.run.number !== before.session.run.number;

export const goesBack = ({ after, before }: Change) =>
  movesOf(after).length < movesOf(before).length;

export const goesOn = ({ after, before }: Change) =>
  movesOf(after).length > movesOf(before).length;
