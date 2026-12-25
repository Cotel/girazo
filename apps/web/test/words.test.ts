import { assert, describe, it } from "@effect/vitest";
import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array } from "effect";

import { catalogs } from "../src/language/catalogs.ts";
import * as Words from "../src/words.ts";

const { en, es } = catalogs;

const id = (index: number) => Card.IdSchema.make(index);

/** An upright Flame about to straighten two of the others, all tilted. */
const flameWith = (
  kinds: readonly Card.Kind[],
  {
    edition = "BeforeReturns",
    points,
    price,
    standing = [],
  }: {
    readonly edition?: Round.Edition;
    readonly points: number;
    readonly price: number;
    readonly standing?: readonly Card.Kind[];
  }
): Round.Round => ({
  ...Round.deal([]),
  edition,
  points,
  price,
  table: [
    Card.arrive("RedArrows", 0),
    ...Array.map(kinds, (kind, index) => ({
      ...Card.arrive(kind, index + 1),
      upright: false,
    })),
    ...Array.map(standing, (kind, index) =>
      Card.arrive(kind, kinds.length + index + 1)
    ),
  ],
});

const costOf = (
  words: typeof en,
  round: Round.Round,
  targets: readonly Card.Id[] = []
) => {
  const plan = Activation.fill(round, {
    ...Activation.start(id(0), 2),
    targets,
  });

  return Words.deal(words, round, { means: "Points", plan }).cost;
};

describe("what Flame says while choosing two cards", () => {
  it("leaves what is scored at the end out of what is left after paying", () => {
    const rich = flameWith(["Bell", "Spring"], {
      edition: "Current",
      points: 4,
      price: 1,
      standing: ["Lantern"],
    });

    assert.strictEqual(costOf(es, rich), "Pagas 3 puntos. Te quedarán 1.");
  });
});

describe("what Flame says in the older games, where points come in time to pay", () => {
  it("names no first card when Bell pays, whatever is chosen", () => {
    const pair = flameWith(["Bell", "Star"], { points: 2, price: 1 });

    const three = flameWith(["Bell", "Star", "Eye"], { points: 2, price: 1 });

    assert.strictEqual(costOf(es, pair), "Pagas 3 puntos. Te quedarán 0.");
    assert.strictEqual(costOf(en, three), "You pay 3 points.");
    assert.strictEqual(
      costOf(en, three, [id(1), id(2)]),
      "You pay 3 points and have 0 left."
    );
  });

  it("names the cards to start with, and only those on the table", () => {
    // Top scores for the cards already upright: with none, it pays nothing.
    const withTop = ["Star", "Spring", "Eye", "Top", "Spring"] as const;
    const alone = flameWith(withTop, { points: 2, price: 2 });

    const both = flameWith(withTop, {
      points: 2,
      price: 2,
      standing: ["Flower", "Sun"],
    });

    assert.strictEqual(costOf(es, alone), "Empieza por Muelle.");
    assert.strictEqual(costOf(es, both), "Empieza por Muelle o Peonza.");

    const springs = flameWith(["Star", "Spring", "Eye", "Spring"], {
      points: 2,
      price: 2,
    });

    assert.strictEqual(costOf(es, springs), "Empieza por Muelle.");
    assert.strictEqual(costOf(en, springs, [id(2)]), "Start with Spring.");
    assert.strictEqual(
      costOf(en, springs, [id(2), id(1)]),
      "You pay 5 points."
    );
  });

  it("names two cards at most, and says it otherwise when there are more", () => {
    // Both Bells ring for any other card, but only one of them for a Bell.
    const bells = ["Bell", "Bell"] as const;

    const four = flameWith(["Eye", "Spiral", "Broom", "Rain", ...bells], {
      points: 7,
      price: 4,
    });

    const two = flameWith(["Eye", "Spiral", ...bells], {
      points: 7,
      price: 4,
    });

    assert.strictEqual(costOf(es, four), "Prueba con Ojo o Espiral.");
    assert.strictEqual(costOf(en, four), "Try Eye or Snail.");
    assert.strictEqual(costOf(es, two), "Empieza por Ojo o Espiral.");
  });
});
