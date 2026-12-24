import { assert, describe, it } from "@effect/vitest";
import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Array, Option } from "effect";

import * as CardText from "../src/art/card-text.ts";
import * as Piece from "../src/art/piece.ts";

const written = (pieces: readonly Piece.Piece[]) =>
  Array.join(
    Array.map(
      pieces,
      Piece.Pieced.$match({
        Sign: ({ glyph }) => `[${glyph}]`,
        Text: ({ text }) => text,
      })
    ),
    " "
  );

const rowsOf = (kind: Card.Kind, edition: Round.Edition) => {
  const terms = Activation.printedTerms(kind, { edition });

  return Array.map(CardText.face(kind, terms, false).lines, ({ pieces }) =>
    written(pieces)
  );
};

const heronCaption = (edition: Round.Edition) =>
  Array.map(
    CardText.face("Heron", Activation.printedTerms("Heron", { edition }), false)
      .caption,
    written
  );

const meansOf = (edition: Round.Edition) =>
  Array.map(
    Activation.printedTerms("Spider", { edition }).choices,
    ({ means }) => means
  );

const clausesOf = (edition: Round.Edition) =>
  CardText.clauses(
    "Lightning",
    Activation.printedTerms("Lightning", { edition })
  );

// Without a browser the words are in English.
describe("what is written on a card", () => {
  it("follows the rules of its game", () => {
    assert.deepStrictEqual(rowsOf("Lightning", "Current"), [
      "[Turn] : +3, +1/card",
    ]);
    assert.deepStrictEqual(rowsOf("Lightning", "WithLocks"), [
      "[Turn] , [Freeze] : +7",
    ]);
    assert.deepStrictEqual(rowsOf("Spider", "Current"), [
      "[Turn] : 1 [Freeze] , +6",
    ]);
    assert.deepStrictEqual(rowsOf("Spider", "WithLocks"), [
      "[Turn] : 1 [Lock] , +6",
    ]);
    assert.deepStrictEqual(rowsOf("Moon", "Current"), [
      "[Turn] : +2, +2/ [Freeze]",
    ]);
    assert.deepStrictEqual(rowsOf("Moon", "WithLocks"), [
      "[Turn] : +2, +2/ [Freeze] [Lock]",
    ]);
  });

  it("tells Heron's five points for company only in new games", () => {
    assert.deepStrictEqual(heronCaption("Current"), [
      "ends [Upright] +1 per other [Upright]",
      "+5 if any",
    ]);
    assert.deepStrictEqual(heronCaption("BeforeReturns"), [
      "ends [Upright]",
      "+1 per other [Upright]",
    ]);
  });

  it("offers to choose a card to freeze, or to lock", () => {
    assert.deepStrictEqual(meansOf("Current"), ["Chilling"]);
    assert.deepStrictEqual(meansOf("WithLocks"), ["Locking"]);
  });

  it("tells Lightning as a score, and before as a cost and an effect", () => {
    assert.deepStrictEqual(clausesOf("Current"), []);
    assert.deepStrictEqual(
      Array.map(clausesOf("WithLocks"), ({ maybeObstacle }) =>
        Option.isNone(maybeObstacle)
      ),
      [true]
    );
  });
});
