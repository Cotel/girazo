import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Data, Function, Option, pipe, Schema } from "effect";

/** What the player is in the middle of: none of this touches the game yet. */
export const AttentionSchema = Schema.TaggedUnion({
  Choosing: { plan: Activation.PlanSchema },
  Consulting: { card: Card.IdSchema },
  Idle: {},
});

export type Attention = typeof AttentionSchema.Type;

export const Attending = AttentionSchema.cases;

export const { guards: isAttending } = AttentionSchema;

export const idle = Attending.Idle.make({});

export const cardAttended = AttentionSchema.match({
  Choosing: ({ plan }) => Option.some(plan.source),
  Consulting: ({ card }) => Option.some(card),
  Idle: () => Option.none<Card.Id>(),
});

/** A finger has no way to look first, so a tap means looking. */
export type Reach = "Direct" | "LookFirst";

/** What tapping a card means right now. */
export type Tap = Data.TaggedEnum<{
  Attends: { readonly attention: Attention };
  Plays: { readonly moves: readonly Move.Move[] };
  Refuses: { readonly card: Card.Id };
}>;

export const Tapped = Data.taggedEnum<Tap>();

const { cases } = Move.MoveSchema;

const without = (ids: readonly Card.Id[], card: Card.Id) =>
  Array.filter(ids, (id) => id !== card);

const canPay = (round: Round.Round, plan: Activation.Plan, card: Card.Id) =>
  Array.contains(Activation.payers(round, plan), card);

/** What tapping a card does while choosing targets and payment. */
const pick = (
  round: Round.Round,
  plan: Activation.Plan,
  card: Card.Id
): Option.Option<Activation.Plan> => {
  const isTarget = Array.contains(plan.targets, card);
  const isPaying = Array.contains(plan.payWith, card);
  const isAiming = plan.targets.length < plan.amount;

  // Sprout's targets can also pay: one tap adds that, and the next lets go.
  if (isTarget && (isPaying || isAiming || !canPay(round, plan, card))) {
    return Option.some({
      ...plan,
      payWith: without(plan.payWith, card),
      targets: without(plan.targets, card),
    });
  }

  const canTarget = Array.contains(Activation.targetOptions(round, plan), card);

  const aimed = { ...plan, targets: [...plan.targets, card] };

  if (canTarget && isAiming && (!isPaying || canPay(round, aimed, card))) {
    return Option.some(Activation.fill(round, aimed));
  }

  if (isPaying) {
    return Option.some({ ...plan, payWith: without(plan.payWith, card) });
  }

  // With everything chosen, the new one replaces the first.
  if (canPay(round, plan, card)) {
    return Option.some({
      ...plan,
      payWith: Array.takeRight(
        [...plan.payWith, card],
        Activation.cardsToPay(round, plan)
      ),
    });
  }

  return canTarget
    ? Option.some({
        ...plan,
        targets: Array.takeRight([...plan.targets, card], plan.amount),
      })
    : Option.none();
};

/** Every card on the table asks for them to know its part in the choice. */
const candidatesIn = Function.memoize((round: Round.Round) =>
  Function.memoize((plan: Activation.Plan): readonly Card.Id[] => {
    if (plan.targets.length < plan.amount) {
      return Array.filter(
        Activation.targetOptions(round, plan),
        (card) =>
          !Array.contains(plan.payWith, card) ||
          canPay(round, { ...plan, targets: [...plan.targets, card] }, card)
      );
    }

    return Activation.cardsToPay(round, plan) === 0
      ? Activation.targetOptions(round, plan)
      : Activation.payers(round, plan);
  })
);

/**
 * What is left to choose comes first; with everything chosen, what can change.
 */
export const candidates = (
  round: Round.Round,
  plan: Activation.Plan
): readonly Card.Id[] => candidatesIn(round)(plan);

/** Just tilting it, for a card that has other uses. */
export const tiltMoves = (
  round: Round.Round,
  card: Card.Card
): Option.Option<readonly Move.Move[]> =>
  Round.PhaseSchema.guards.Playing(round.phase) &&
  Round.canBeTurned(round, card)
    ? Activation.moves(round, Activation.start(card.id, 0))
    : Option.none();

const movesWhilePlaying = (
  round: Round.Round,
  card: Card.Card
): Option.Option<readonly Move.Move[]> => {
  if (Round.canDrawWith(round, card)) {
    return Option.some([cases.DrawCard.make({ card: card.id })]);
  }

  if (Round.canStraightenItself(round, card)) {
    return Option.some([cases.StraightenItself.make({ card: card.id })]);
  }

  return tiltMoves(round, card);
};

/** What the card does without choosing anything else, if it can do it now. */
export const directMoves = (
  round: Round.Round,
  card: Card.Card
): Option.Option<readonly Move.Move[]> => {
  if (Round.PhaseSchema.guards.ChoosingFree(round.phase)) {
    return Array.contains(Round.targets(round), card.id)
      ? Option.some([cases.StraightenFree.make({ target: card.id })])
      : Option.none();
  }

  return Round.PhaseSchema.guards.Playing(round.phase)
    ? movesWhilePlaying(round, card)
    : Option.none();
};

/** Cloud: tilting for a point and paying to draw are two separate things. */
export const hasTwoUses = (round: Round.Round, card: Card.Card) =>
  Round.canDrawWith(round, card) && Option.isSome(tiltMoves(round, card));

/** Whether playing it takes choosing on its large copy first. */
export const hasOptions = (round: Round.Round, card: Card.Card) =>
  card.upright &&
  Array.isReadonlyArrayNonEmpty(Activation.choices(round, card));

const hasTwoModes = (kind: Card.Kind) =>
  kind === "Cloud" ||
  Option.exists(Card.straightener(kind), ({ reach }) => reach > 1);

/**
 * With two modes it asks even if only one can be used now, so that it always
 * works the same and says what the other one lacks.
 */
const asksFirst = (round: Round.Round, { kind }: Card.Card) =>
  Round.PhaseSchema.guards.Playing(round.phase) && hasTwoModes(kind);

const mustChoose = (round: Round.Round, card: Card.Card) =>
  card.kind === "Wind" &&
  Round.PhaseSchema.guards.Playing(round.phase) &&
  Round.canBeTurned(round, card) &&
  hasOptions(round, card);

export const canActivate = (round: Round.Round, card: Card.Card) =>
  mustChoose(round, card) || Option.isSome(directMoves(round, card));

/** Starts choosing cards for an option that can be paid for. */
export const chooseOption = (
  round: Round.Round,
  source: Card.Id,
  amount: number
): Option.Option<Attention> =>
  pipe(
    Round.findCard(round, source),
    // Tilted, it can still be the free card of the turn.
    Option.filter((card) => card.upright && canActivate(round, card)),
    Option.map((card) => Activation.choices(round, card)),
    Option.flatMap(
      Array.findFirst(
        (choice) =>
          choice.amount === amount && Option.isNone(choice.maybeObstacle)
      )
    ),
    Option.map(() =>
      Attending.Choosing.make({
        plan: Activation.fill(round, Activation.start(source, amount)),
      })
    )
  );

/** What a click opens: its large copy, or the choice if it has only one. */
const opening = (
  round: Round.Round,
  card: Card.Card
): Option.Option<Attention> =>
  asksFirst(round, card) && canActivate(round, card)
    ? Option.some(Attending.Consulting.make({ card: card.id }))
    : chooseOption(round, card.id, 1);

/** Whether a click leads to choosing, rather than playing it at once. */
export const leadsToChoice = (round: Round.Round, card: Card.Card) =>
  Option.isSome(opening(round, card));

const activate = (round: Round.Round, card: Card.Card): Tap =>
  pipe(
    opening(round, card),
    Option.map((attention) => Tapped.Attends({ attention })),
    Option.orElse(() =>
      Option.map(directMoves(round, card), (moves) => Tapped.Plays({ moves }))
    ),
    Option.getOrElse(() => Tapped.Refuses({ card: card.id }))
  );

export const tap = (
  round: Round.Round,
  attention: Attention,
  { card, reach }: { card: Card.Id; reach: Reach }
): Tap => {
  if (isAttending.Choosing(attention)) {
    return Option.match(pick(round, attention.plan, card), {
      onNone: () => Tapped.Refuses({ card }),
      onSome: (plan) =>
        Tapped.Attends({ attention: Attending.Choosing.make({ plan }) }),
    });
  }

  if (reach === "LookFirst") {
    return Tapped.Attends({ attention: Attending.Consulting.make({ card }) });
  }

  return pipe(
    Round.findCard(round, card),
    Option.match({
      onNone: () => Tapped.Refuses({ card }),
      onSome: (found) => activate(round, found),
    })
  );
};

/** Just tilting the card being used, while its choice is open. */
export const justTilting = (
  round: Round.Round,
  attention: Attention
): Option.Option<Card.Id> =>
  pipe(
    Option.liftPredicate(attention, isAttending.Choosing),
    Option.flatMap(({ plan }) => Round.findCard(round, plan.source)),
    Option.filter((card) => Option.isSome(tiltMoves(round, card))),
    Option.map(({ id }) => id)
  );

/** The moves ready to confirm, if everything is chosen. */
export const readyMoves = (round: Round.Round, attention: Attention) =>
  pipe(
    Option.liftPredicate(attention, isAttending.Choosing),
    Option.filter(({ plan }) => Activation.isComplete(round, plan)),
    Option.flatMap(({ plan }) => Activation.moves(round, plan))
  );
