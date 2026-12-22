import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Data, Option, pipe, Schema } from "effect";

/** En qué está quien juega: nada de esto toca todavía la partida. */
export const AttentionSchema = Schema.TaggedUnion({
  Choosing: { plan: Activation.PlanSchema },
  Consulting: { card: Card.IdSchema },
  Idle: {},
});

export type Attention = typeof AttentionSchema.Type;

export const Attending = AttentionSchema.cases;

export const { guards: isAttending } = AttentionSchema;

export const idle = Attending.Idle.make({});

/** Con el dedo no hay forma de mirar antes, así que tocar es mirar. */
export type Reach = "Direct" | "LookFirst";

/** Lo que significa tocar una carta en este momento. */
export type Tap = Data.TaggedEnum<{
  Attends: { readonly attention: Attention };
  Plays: { readonly moves: readonly Move.Move[] };
  Refuses: { readonly card: Card.Id };
}>;

export const Tapped = Data.taggedEnum<Tap>();

const { cases } = Move.MoveSchema;

const without = (ids: readonly Card.Id[], card: Card.Id) =>
  Array.filter(ids, (id) => id !== card);

/** Lo que hace tocar una carta al elegir objetivos y pago. */
const pick = (
  round: Round.Round,
  plan: Activation.Plan,
  card: Card.Id
): Option.Option<Activation.Plan> => {
  if (Array.contains(plan.targets, card)) {
    return Option.some({ ...plan, targets: without(plan.targets, card) });
  }

  if (Array.contains(plan.payWith, card)) {
    return Option.some({ ...plan, payWith: without(plan.payWith, card) });
  }

  const canTarget = Array.contains(
    Activation.targets(round, plan.source),
    card
  );

  if (canTarget && plan.targets.length < plan.amount) {
    return Option.some(
      Activation.fill(round, { ...plan, targets: [...plan.targets, card] })
    );
  }

  // Con todo elegido, la nueva sustituye a la primera.
  if (Array.contains(Activation.payers(round, plan), card)) {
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

/** Lo que falta por elegir va delante; con todo elegido, lo que se cambia. */
export const candidates = (
  round: Round.Round,
  plan: Activation.Plan
): readonly Card.Id[] => {
  if (plan.targets.length < plan.amount) {
    return Array.difference(
      Activation.targets(round, plan.source),
      plan.payWith
    );
  }

  return Activation.cardsToPay(round, plan) === 0
    ? Activation.targets(round, plan.source)
    : Activation.payers(round, plan);
};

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

  return Round.canBeTurned(card)
    ? Activation.moves(round, Activation.start(card.id, 0))
    : Option.none();
};

/** Lo que hace la carta sin elegir nada más, si puede hacer algo ahora. */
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

/** Si antes de jugarla hay que elegir en su copia grande. */
export const hasOptions = ({ kind, upright }: Card.Card) =>
  upright && Card.hasTargets(kind);

/** Lo que Nube enseña no se deshace: con un clic suelto sería un descuido. */
const asksFirst = (round: Round.Round, card: Card.Card) =>
  hasOptions(card) ||
  (card.kind === "Cloud" && Round.PhaseSchema.guards.Playing(round.phase));

const activate = (round: Round.Round, card: Card.Card): Tap =>
  Option.match(directMoves(round, card), {
    onNone: () => Tapped.Refuses({ card: card.id }),
    onSome: (moves) =>
      asksFirst(round, card)
        ? Tapped.Attends({
            attention: Attending.Consulting.make({ card: card.id }),
          })
        : Tapped.Plays({ moves }),
  });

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

/** Empieza a elegir cartas para una opción que se pueda pagar. */
export const chooseOption = (
  round: Round.Round,
  source: Card.Id,
  amount: number
): Option.Option<Attention> =>
  pipe(
    Round.findCard(round, source),
    Option.filter((card) => Option.isSome(directMoves(round, card))),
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

/** Las jugadas listas para confirmar, si está todo elegido. */
export const readyMoves = (round: Round.Round, attention: Attention) =>
  pipe(
    Option.liftPredicate(attention, isAttending.Choosing),
    Option.filter(({ plan }) => Activation.isComplete(round, plan)),
    Option.flatMap(({ plan }) => Activation.moves(round, plan))
  );
