import type * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Data, Option } from "effect";

/** Lo elegido para enderezar antes de confirmar. */
export interface Selection {
  readonly maybeTarget: Option.Option<Card.Id>;
  readonly payWith: readonly Card.Id[];
}

export const empty: Selection = { maybeTarget: Option.none(), payWith: [] };

export const isEmpty = (selection: Selection) =>
  Option.isNone(selection.maybeTarget);

/** Lo que significa tocar una carta en este momento. */
export type Tap = Data.TaggedEnum<{
  Plays: { readonly move: Move.Move };
  Refuses: { readonly card: Card.Id };
  Selects: { readonly selection: Selection };
}>;

export const Tapped = Data.taggedEnum<Tap>();

const { cases } = Move.MoveSchema;

const select = (target: Card.Id) =>
  Tapped.Selects({
    selection: { maybeTarget: Option.some(target), payWith: [] },
  });

/** Con el pago ya completo, la nueva sustituye a la primera elegida. */
const addPayer = (round: Round.Round, payWith: readonly Card.Id[]) =>
  Array.takeRight(payWith, round.price);

const tapWhileStraightening = (
  round: Round.Round,
  selection: Selection,
  card: Card.Id
): Tap => {
  const canTarget = Array.contains(Round.targets(round), card);

  if (Option.isNone(selection.maybeTarget)) {
    return canTarget ? select(card) : Tapped.Refuses({ card });
  }

  const target = selection.maybeTarget.value;

  if (card === target) {
    return Tapped.Selects({ selection: empty });
  }

  if (Array.contains(selection.payWith, card)) {
    return Tapped.Selects({
      selection: {
        ...selection,
        payWith: Array.filter(selection.payWith, (id) => id !== card),
      },
    });
  }

  if (Array.contains(Round.payers(round, target), card)) {
    return Tapped.Selects({
      selection: {
        ...selection,
        payWith: addPayer(round, [...selection.payWith, card]),
      },
    });
  }

  return canTarget ? select(card) : Tapped.Refuses({ card });
};

export const tap = (
  round: Round.Round,
  selection: Selection,
  card: Card.Id
): Tap =>
  Round.PhaseSchema.match(round.phase, {
    ChoosingFree: () =>
      Array.contains(Round.targets(round), card)
        ? Tapped.Plays({ move: cases.StraightenFree.make({ target: card }) })
        : Tapped.Refuses({ card }),
    Finished: () => Tapped.Refuses({ card }),
    Playing: () =>
      Option.exists(Round.findCard(round, card), ({ upright }) => upright)
        ? Tapped.Plays({ move: cases.Turn.make({ card }) })
        : Tapped.Refuses({ card }),
    Straightening: () => tapWhileStraightening(round, selection, card),
  });

/** La jugada lista para confirmar, si el pago está completo. */
export const readyMove = (round: Round.Round, selection: Selection) =>
  Option.gen(function* readyStraighten() {
    const target = yield* selection.maybeTarget;

    const payment = yield* Round.payment(round);

    const isPaid =
      payment === "Points" || selection.payWith.length === round.price;

    return yield* isPaid
      ? Option.some(
          cases.Straighten.make({ payWith: selection.payWith, target })
        )
      : Option.none();
  });
