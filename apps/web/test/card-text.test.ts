import { assert, describe, it } from "@effect/vitest";
import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Array, Option } from "effect";

import * as CardText from "../src/art/card-text.ts";
import * as Piece from "../src/art/piece.ts";
import * as Spoken from "../src/screen/spoken.ts";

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

const captionOf = (kind: Card.Kind, edition: Round.Edition) =>
  Array.map(
    CardText.face(kind, Activation.printedTerms(kind, { edition }), false)
      .caption,
    written
  );

const meansOf = (edition: Round.Edition) =>
  Array.map(
    Activation.printedTerms("Spider", { edition }).choices,
    ({ means }) => means
  );

const rulesOf = (kind: Card.Kind, edition: Round.Edition) =>
  Array.map(
    CardText.clauses(kind, Activation.printedTerms(kind, { edition })),
    ({ cost, effect }) => `${cost} ${effect}`
  );

const emptyDeck = (kind: Card.Kind): Activation.Terms => ({
  ...Activation.printedTerms(kind, { edition: "Current" }),
  maybeObstacle: Option.some(
    Activation.Obstructed.FewInPile({ found: 0, needed: 1 })
  ),
});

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
    assert.deepStrictEqual(captionOf("Heron", "Current"), [
      "ends [Upright] with others",
      "+5, +1 per other",
    ]);
    assert.deepStrictEqual(captionOf("Heron", "BeforeReturns"), [
      "ends [Upright]",
      "+1 per other [Upright]",
    ]);
  });

  it("leaves Top out of its own count in the games dealt before", () => {
    assert.deepStrictEqual(captionOf("Top", "Current"), [
      "on [Straighten] +2 per",
      "[Upright] card, max. 6",
    ]);

    for (const edition of ["BeforeTopItself", "BeforeReturns"] as const) {
      assert.deepStrictEqual(captionOf("Top", edition), [
        "on [Straighten] +2 per",
        "other [Upright] , max. 6",
      ]);
    }
  });

  it("offers to choose a card to freeze, or to lock", () => {
    assert.deepStrictEqual(meansOf("Current"), ["Chilling"]);
    assert.deepStrictEqual(meansOf("WithLocks"), ["Locking"]);
  });

  it("explains Lightning, Spider and Cherry with the rules of their game", () => {
    assert.deepStrictEqual(rulesOf("Lightning", "Current"), [
      "Tap Lightning: score 3 points, plus 1 for each card you have already tapped this turn.",
    ]);
    assert.deepStrictEqual(rulesOf("Lightning", "WithLocks"), [
      "Tap and freeze Lightning: score 7 points.",
    ]);
    assert.deepStrictEqual(rulesOf("Spider", "Current"), [
      "Tap Spider: freeze another card and score 6 points.",
    ]);
    assert.deepStrictEqual(rulesOf("Spider", "WithLocks"), [
      "Tap Spider: lock another card until the round ends and score 6 points.",
    ]);
    assert.deepStrictEqual(rulesOf("Cherry", "Current"), [
      "Tap Cherry: double your next move that scores this turn.",
    ]);
    assert.deepStrictEqual(rulesOf("Cherry", "BeforeReturns"), [
      "Tap Cherry: double the next points you score by using a card this turn.",
    ]);
  });

  it("explains every way to use a card, and never without words", () => {
    assert.deepStrictEqual(rulesOf("Wave", "Current"), [
      "Tap Wave: score 2 points.",
      "Pay 1 point: untap Wave and score 1.",
    ]);
    assert.deepStrictEqual(rulesOf("RedArrows", "Current"), [
      "Tap Flame and pay 1 point: untap another card.",
      "Tap Flame and pay 3 points: untap 2 other cards.",
    ]);

    for (const kind of Card.KindSchema.literals) {
      const alone = {
        ...Activation.printedTerms(kind, { edition: "Current" }),
        choices: [],
      };

      const scoresAlone = kind === "Spider" || kind === "Wind";

      if (scoresAlone || !Card.hasTargets(kind)) {
        assert.isNotEmpty(CardText.clauses(kind, alone)[0]?.effect);
      }
    }
  });

  it("puts an or only between uses of which one is done", () => {
    const divided = Array.filter(Card.KindSchema.literals, (kind) =>
      CardText.areAlternatives(
        CardText.clauses(
          kind,
          Activation.printedTerms(kind, { edition: "Current" })
        )
      )
    );

    assert.sameMembers([...divided], ["RedArrows", "GreenArrows"]);
    assert.deepStrictEqual(
      Spoken.rulesOf(
        "GreenArrows",
        Activation.printedTerms("GreenArrows", { edition: "Current" })
      ),
      [
        "Tap Sprout and freeze 1 card: untap another card.",
        "Or:",
        "Tap Sprout and freeze 3 cards: untap 2 other cards.",
      ]
    );
  });

  it("strikes only the use that something stops", () => {
    const [bubble] = CardText.clauses("Bubble", emptyDeck("Bubble"));
    const [tilt, draw] = CardText.clauses("Cloud", emptyDeck("Cloud"));

    assert.deepStrictEqual(
      Array.map([bubble, tilt, draw], (clause) =>
        Option.isSome(clause?.maybeObstacle ?? Option.none())
      ),
      [true, false, true]
    );
  });
});
