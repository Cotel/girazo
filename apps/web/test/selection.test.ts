import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Option, Result } from "effect";

import * as Selection from "../src/selection.ts";

const { cases } = Move.MoveSchema;

const star = Card.IdSchema.make(0);

const arch = Card.IdSchema.make(1);

const eye = Card.IdSchema.make(2);

const order: readonly Card.Kind[] = ["Star", "Arch", "Eye", "Eye", "Star"];

const after = (...moves: readonly Move.Move[]) =>
  Array.reduce(
    moves,
    Round.deal(order),
    (round, move) => Result.getOrThrow(Round.play(round, move)).round
  );

const selectionAfter = (
  round: Round.Round,
  selection: Selection.Selection,
  card: Card.Id
) => {
  const tapped = Selection.tap(round, selection, card);

  assert.isTrue(Selection.Tapped.$is("Selects")(tapped));

  return Selection.Tapped.$is("Selects")(tapped) ? tapped.selection : selection;
};

describe("elegir con toques", () => {
  it("tocar una carta de pie la gira y tocar una girada se rechaza", () => {
    const turned = after(cases.Turn.make({ card: star }));

    assert.deepStrictEqual(
      Selection.tap(Round.deal(order), Selection.empty, star),
      Selection.Tapped.Plays({ move: cases.Turn.make({ card: star }) })
    );
    assert.deepStrictEqual(
      Selection.tap(turned, Selection.empty, star),
      Selection.Tapped.Refuses({ card: star })
    );
  });

  it("no hay nada que confirmar hasta elegir carta y pago", () => {
    const round = after(
      cases.Turn.make({ card: star }),
      cases.Turn.make({ card: arch })
    );

    const withTarget = selectionAfter(round, Selection.empty, star);
    const withPayment = selectionAfter(round, withTarget, eye);

    assert.isTrue(Option.isNone(Selection.readyMove(round, Selection.empty)));
    assert.isTrue(Option.isNone(Selection.readyMove(round, withTarget)));
    assert.deepStrictEqual(
      Selection.readyMove(round, withPayment),
      Option.some(cases.Straighten.make({ payWith: [eye], target: star }))
    );
  });

  it("volver a tocar la carta elegida la suelta", () => {
    const round = after(
      cases.Turn.make({ card: star }),
      cases.Turn.make({ card: arch })
    );

    const withTarget = selectionAfter(round, Selection.empty, star);

    assert.isTrue(Selection.isEmpty(selectionAfter(round, withTarget, star)));
  });
});
