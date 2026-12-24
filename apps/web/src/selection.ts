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

/** Just tilting it, for a card that can also be used without tilting. */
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

/**
 * What they reveal cannot be undone: on a single click it would be a slip.
 */
const revealing: ReadonlySet<Card.Kind> = new Set(["Bubble", "Cloud", "Rain"]);

/** Spider asks even with nothing to choose, so that it always works the same. */
const asksFirst = (round: Round.Round, card: Card.Card) =>
  (card.upright && Card.hasTargets(card.kind)) ||
  (revealing.has(card.kind) && Round.PhaseSchema.guards.Playing(round.phase));

const mustChoose = (round: Round.Round, card: Card.Card) =>
  card.kind === "Wind" &&
  Round.PhaseSchema.guards.Playing(round.phase) &&
  Round.canBeTurned(round, card) &&
  hasOptions(round, card);

export const canActivate = (round: Round.Round, card: Card.Card) =>
  mustChoose(round, card) || Option.isSome(directMoves(round, card));

const activate = (round: Round.Round, card: Card.Card): Tap => {
  if (asksFirst(round, card) && canActivate(round, card)) {
    return Tapped.Attends({
      attention: Attending.Consulting.make({ card: card.id }),
    });
  }

  return Option.match(directMoves(round, card), {
    onNone: () => Tapped.Refuses({ card: card.id }),
    onSome: (moves) => Tapped.Plays({ moves }),
  });
};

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

/** Starts choosing cards for an option that can be paid for. */
export const chooseOption = (
  round: Round.Round,
  source: Card.Id,
  amount: number
): Option.Option<Attention> =>
  pipe(
    Round.findCard(round, source),
    Option.filter((card) => canActivate(round, card)),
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

/** The moves ready to confirm, if everything is chosen. */
export const readyMoves = (round: Round.Round, attention: Attention) =>
  pipe(
    Option.liftPredicate(attention, isAttending.Choosing),
    Option.filter(({ plan }) => Activation.isComplete(round, plan)),
    Option.flatMap(({ plan }) => Activation.moves(round, plan))
  );
