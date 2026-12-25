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
    Option.filter(
      (aim) => aim !== "Chilling" && aim !== "Locking" && aim !== "Turning"
    ),
    Option.match({
      onNone: () => obstacles.explain(reason),
      onSome: (aim) => obstacles.nothingToAim[aim],
    })
  );

/** What a lock forbids depends on how the card stands. */
export const locked = ({ state }: Catalog, card: Card.Card) =>
  card.isLocked
    ? [state.locked, card.upright ? state.lockedUpright : state.lockedTilted]
    : [];

/** On an upright frozen card the ice already said it cannot be tilted. */
const lockedUnderIce = (words: Catalog, card: Card.Card) =>
  card.isLocked && card.upright ? [words.state.locked] : locked(words, card);

const frozen = ({ state }: Catalog, card: Card.Card, turn: number) =>
  pipe(
    card.maybeFreeze,
    Option.filter(() => Card.isFrozen(card, turn)),
    Option.match({
      onNone: () => [],
      onSome: ({ through }) => [
        state.frozenThroughTurn(Math.min(through, Round.TURNS)),
        ...(card.upright ? [state.frozenUpright] : []),
      ],
    })
  );

/** What holds the card, and for how long: its marks do not tell. */
export const held = (words: Catalog, card: Card.Card, turn: number) =>
  Array.join(
    Card.isFrozen(card, turn)
      ? [...frozen(words, card, turn), ...lockedUnderIce(words, card)]
      : locked(words, card),
    " "
  );

/** How the card stands, when it cannot be used now. */
export const standing = (
  words: Catalog,
  round: Round.Round,
  card: Card.Card
) => {
  if (Card.isHeld(card, round.turn)) {
    return held(words, card, round.turn);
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
    Accompanied: ({ amount, extra }) => tallies.accompanied(amount, extra),
    Price: ({ price }) => tallies.price(price),
    Freed: ({ amount }) => tallies.freed(amount),
    Thawed: ({ amount }) => tallies.thawed(amount),
    Froze: ({ amount }) => tallies.froze(amount),
    TiltedBefore: ({ amount }) => tallies.tiltedBefore(amount),
    StillTapped: ({ kind }) => tallies.stillTapped(kind),
    StoodUp: ({ amount }) => tallies.stoodUp(amount),
    Untapped: () => tallies.untapped,
    StillUpright: ({ kind }) => tallies.stillUpright(kind),
    Tilted: ({ amount }) => tallies.tilted(amount),
    Upright: ({ amount }) => tallies.upright(amount),
  });

/** The scoreboard, read aloud: its bare numbers mean nothing unseen. */
export const scoreboard = ({ scoreboard: words }: Catalog, run: Run.Run) => {
  const { multiplier, phase, points, price, turn } = run.round;

  const line = words.spoken({
    goal: Run.goalOf(run),
    isFree: Round.PhaseSchema.guards.ChoosingFree(phase),
    owned: points,
    price,
    round: run.number,
    turn,
  });

  return multiplier > 1 ? `${line} ${words.multiplying(multiplier)}` : line;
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

/** More names than these would push the notice over the points on a phone. */
const MOST_NAMED = 2;

/** What the choice under way takes, and what its button says. */
export const deal = (
  { cards, choosing }: Catalog,
  round: Round.Round,
  {
    means,
    plan,
  }: { readonly means: Activation.Means; readonly plan: Activation.Plan }
) => {
  const { amount } = plan;

  const total = Option.match(Activation.paymentOf(round, plan.source), {
    onNone: () => 0,
    onSome: (payment) =>
      Activation.totalFor(payment, { amount, price: round.price }),
  });

  const left =
    round.points -
    total +
    (means === "Points" ? Activation.pointsFromOthers(round, plan) : 0);

  const agreed = choosing.deals[means]({
    amount,
    maybeLeft: Option.liftPredicate(left, (points) => points >= 0),
    total,
  });

  // Flame picks the only one that can go first: it is told why until both are.
  const isAiming = plan.targets.length < amount;

  const firsts = pipe(
    Activation.requiredFirsts(
      round,
      isAiming ? { ...plan, targets: [] } : plan
    ),
    Array.map((id) => Round.findCard(round, id)),
    Array.getSomes,
    Array.map(({ kind }) => cards.names[kind]),
    Array.dedupe
  );

  if (Array.isReadonlyArrayEmpty(firsts)) {
    return agreed;
  }

  return {
    ...agreed,
    cost:
      firsts.length > MOST_NAMED
        ? choosing.startWithSome(Array.take(firsts, MOST_NAMED))
        : choosing.startWith(firsts),
  };
};
