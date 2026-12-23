import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option, pipe } from "effect";

import type { Catalog } from "./language/en.ts";
import * as Selection from "./selection.ts";
import * as Tally from "./tally.ts";

/** Why an option is struck out. */
export const obstacle = (
  { obstacles }: Catalog,
  kind: Card.Kind,
  reason: Activation.Obstacle
) =>
  pipe(
    Card.aim(kind),
    Option.filter(() => Activation.Obstructed.$is("FewTargets")(reason)),
    Option.filter((aim) => aim !== "FreezingForRound" && aim !== "Turning"),
    Option.match({
      onNone: () => obstacles.explain(reason),
      onSome: (aim) => obstacles.nothingToAim[aim],
    })
  );

/** How long the ice lasts, which the flake only tells by its color. */
const thaw = ({ state }: Catalog, card: Card.Card) =>
  pipe(
    card.maybeFreeze,
    Option.filter(() => !Round.isFrozenForRound(card)),
    Option.match({
      onNone: () => state.frozenThroughRound,
      onSome: ({ through }) =>
        state.frozenThroughTurn(Math.min(through, Round.TURNS)),
    })
  );

export const frozen = (words: Catalog, card: Card.Card) =>
  card.upright
    ? `${thaw(words, card)} ${words.state.heldUpright}`
    : thaw(words, card);

/** How the card stands, when it cannot be used now. */
export const standing = (
  words: Catalog,
  round: Round.Round,
  card: Card.Card
) => {
  if (Card.isFrozen(card, round.turn)) {
    return frozen(words, card);
  }

  if (!card.upright) {
    return words.state.alreadyTilted;
  }

  return Round.PhaseSchema.guards.ChoosingFree(round.phase)
    ? words.state.chooseFree
    : "";
};

/** Why a card gave those points, to go beside the number. */
export const tally = ({ tallies }: Catalog, reason: Tally.Reason) =>
  Tally.matchReason(reason, {
    OnTable: ({ amount }) => tallies.onTable(amount),
    AllTilted: ({ amount }) => tallies.allTilted(amount),
    Price: ({ price }) => tallies.price(price),
    Thawed: ({ amount }) => tallies.thawed(amount),
    StillTapped: () => tallies.stillTapped,
    Untapped: () => tallies.untapped,
    StillUpright: () => tallies.stillUpright,
    Tilted: ({ amount }) => tallies.tilted(amount),
    Upright: ({ amount }) => tallies.upright(amount),
  });

/** The scoreboard, read aloud: its bare numbers mean nothing unseen. */
export const scoreboard = ({ scoreboard: words }: Catalog, run: Run.Run) => {
  const { isDoubling, phase, points, price, turn } = run.round;

  const line = words.spoken({
    goal: Run.goalOf(run),
    isFree: Round.PhaseSchema.guards.ChoosingFree(phase),
    owned: points,
    price,
    round: run.number,
    turn,
  });

  return isDoubling ? `${line} ${words.doubling}` : line;
};

export const explainCloning = (
  round: Round.Round,
  card: Card.Card,
  attention: Selection.Attention
) => {
  if (card.kind !== "Butterfly") {
    return false;
  }

  if (Selection.isAttending.Consulting(attention)) {
    return (
      attention.card === card.id &&
      Array.some(
        round.table,
        (other) => other.id !== card.id && other.kind === "Butterfly"
      )
    );
  }

  return (
    Selection.isAttending.Choosing(attention) &&
    attention.plan.source !== card.id &&
    Array.some(
      round.table,
      (other) =>
        other.id === attention.plan.source && other.kind === "Butterfly"
    )
  );
};
