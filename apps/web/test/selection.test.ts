import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Option } from "effect";

import * as Selection from "../src/selection.ts";

const { cases } = Move.MoveSchema;

const { Attending, isAttending, Tapped } = Selection;

const id = (position: number) => Card.IdSchema.make(position);

const [first, second, third, fourth] = [id(0), id(1), id(2), id(3)];

/** A table laid out by hand. */
const tableOf = (
  cards: readonly (readonly [Card.Kind, "Turned" | "Upright"])[],
  changes: Partial<Round.Round> = {}
): Round.Round => ({
  ...Round.deal([]),
  table: Array.map(cards, ([kind, pose], index) => ({
    ...Card.arrive(kind, index),
    upright: pose === "Upright",
  })),
  ...changes,
});

const direct = (card: Card.Id) => ({ card, reach: "Direct" }) as const;

const touch = (card: Card.Id) => ({ card, reach: "LookFirst" }) as const;

const tapAll = (
  round: Round.Round,
  start: Selection.Attention,
  cards: readonly Card.Id[]
) =>
  Array.reduce(cards, start, (attention, card) => {
    const tap = Selection.tap(round, attention, touch(card));

    return Tapped.$is("Attends")(tap) ? tap.attention : attention;
  });

const choose = (round: Round.Round, amount: number) =>
  Option.getOrThrow(Selection.chooseOption(round, first, amount));

describe("looking and activating", () => {
  const round = tableOf([
    ["Star", "Upright"],
    ["RedArrows", "Upright"],
    ["Eye", "Turned"],
  ]);

  it("a tap only shows the card, even if already tilted", () => {
    for (const card of [first, second, third]) {
      assert.deepStrictEqual(
        Selection.tap(round, Selection.idle, touch(card)),
        Tapped.Attends({ attention: Attending.Consulting.make({ card }) })
      );
    }
  });

  it("a click tilts a card that scores, and opens one with choices", () => {
    assert.deepStrictEqual(
      Selection.tap(round, Selection.idle, direct(first)),
      Tapped.Plays({ moves: [cases.Turn.make({ card: first })] })
    );
    assert.deepStrictEqual(
      Selection.tap(round, Selection.idle, direct(second)),
      Tapped.Attends({ attention: Attending.Consulting.make({ card: second }) })
    );
    assert.deepStrictEqual(
      Selection.tap(round, Selection.idle, direct(third)),
      Tapped.Refuses({ card: third })
    );
  });

  it("a card that cannot pay can still be tilted alone", () => {
    assert.isTrue(Option.isNone(Selection.chooseOption(round, second, 1)));
    assert.deepStrictEqual(
      Option.flatMap(Round.findCard(round, second), (card) =>
        Selection.directMoves(round, card)
      ),
      Option.some([cases.Turn.make({ card: second })])
    );
  });
});

describe("cards that do something without tilting", () => {
  it("Cloud is looked at before paying, also with the mouse", () => {
    const round = tableOf([["Cloud", "Upright"]], {
      drawPile: ["Star"],
      points: 1,
    });

    assert.deepStrictEqual(
      Selection.tap(round, Selection.idle, direct(first)),
      Tapped.Attends({ attention: Attending.Consulting.make({ card: first }) })
    );
    assert.deepStrictEqual(
      Option.flatMap(Round.findCard(round, first), (card) =>
        Selection.directMoves(round, card)
      ),
      Option.some([cases.DrawCard.make({ card: first })])
    );
  });

  it("a tilted Wave pays and straightens itself", () => {
    const cards = [["Wave", "Turned"]] as const;

    assert.deepStrictEqual(
      Selection.tap(
        tableOf(cards, { points: 1 }),
        Selection.idle,
        direct(first)
      ),
      Tapped.Plays({ moves: [cases.StraightenItself.make({ card: first })] })
    );
    assert.deepStrictEqual(
      Selection.tap(tableOf(cards), Selection.idle, direct(first)),
      Tapped.Refuses({ card: first })
    );
  });

  it("Butterfly asks whom to clone", () => {
    const round = tableOf([
      ["Butterfly", "Upright"],
      ["Star", "Upright"],
      ["Eye", "Turned"],
    ]);

    assert.deepStrictEqual(
      Selection.readyMoves(round, tapAll(round, choose(round, 1), [third])),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Aim.make({ target: third }),
      ])
    );
  });
});

describe("choosing cards before paying", () => {
  it("Flame asks for two targets and plays nothing until confirmed", () => {
    const round = tableOf(
      [
        ["RedArrows", "Upright"],
        ["Star", "Turned"],
        ["Star", "Turned"],
        ["Eye", "Turned"],
      ],
      { points: 9 }
    );

    const start = choose(round, 2);
    const one = tapAll(round, start, [second]);
    const two = tapAll(round, one, [fourth]);

    assert.isTrue(Option.isNone(Selection.readyMoves(round, one)));
    assert.deepStrictEqual(
      Selection.readyMoves(round, two),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Straighten.make({ payWith: [], target: second }),
        cases.Straighten.make({ payWith: [], target: fourth }),
      ])
    );

    // With both chosen, tapping another replaces the first.
    const changed = tapAll(round, two, [third]);

    assert.deepStrictEqual(
      isAttending.Choosing(changed) ? changed.plan.targets : [],
      [fourth, third]
    );
  });

  it("Sprout keeps target and payment apart, and can freeze itself", () => {
    const round = tableOf([
      ["GreenArrows", "Upright"],
      ["Star", "Turned"],
      ["Star", "Turned"],
    ]);

    const ready = tapAll(round, choose(round, 1), [second, first]);

    assert.deepStrictEqual(
      Selection.readyMoves(round, ready),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Straighten.make({ payWith: [first], target: second }),
        // The two Stars could still pay for a second one.
        cases.StopStraightening.make({}),
      ])
    );
  });

  it("Sprout can freeze the card it straightens with a second tap", () => {
    const round = tableOf([
      ["GreenArrows", "Upright"],
      ["Star", "Turned"],
      ["Eye", "Turned"],
    ]);

    const both = tapAll(round, choose(round, 1), [second, second]);
    const none = tapAll(round, both, [second]);

    assert.deepStrictEqual(
      Selection.readyMoves(round, both),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Straighten.make({ payWith: [second], target: second }),
        cases.StopStraightening.make({}),
      ])
    );
    assert.deepStrictEqual(isAttending.Choosing(none) ? none.plan : null, {
      amount: 1,
      payWith: [],
      source: first,
      targets: [],
    });
  });

  it("with nothing to decide, only confirming is left", () => {
    const round = tableOf([
      ["Arch", "Upright"],
      ["Star", "Turned"],
      ["Eye", "Upright"],
    ]);

    assert.deepStrictEqual(
      Selection.readyMoves(round, choose(round, 1)),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Aim.make({ target: second }),
      ])
    );
  });

  it("Spider only asks to confirm when there is no other card to lock", () => {
    const alone = tableOf([["Spider", "Upright"]]);

    const [spider] = alone.table;

    assert.isDefined(spider);
    assert.isFalse(Selection.hasOptions(alone, spider));
    assert.deepStrictEqual(
      Selection.tap(alone, Selection.idle, direct(first)),
      Tapped.Attends({ attention: Attending.Consulting.make({ card: first }) })
    );
    assert.deepStrictEqual(
      Selection.directMoves(alone, spider),
      Option.some([cases.Turn.make({ card: first })])
    );

    for (const pose of ["Turned", "Upright"] as const) {
      const accompanied = tableOf([
        ["Spider", "Upright"],
        ["Star", pose],
      ]);

      assert.isTrue(Selection.hasOptions(accompanied, spider));
    }
  });

  it("Sprout can freeze any card: upright, frozen or locked", () => {
    const round = tableOf(
      [
        ["GreenArrows", "Upright"],
        ["Star", "Turned"],
        ["Eye", "Upright"],
        ["Eye", "Turned"],
        ["Moon", "Upright"],
      ],
      { price: 2 }
    );

    const held = {
      ...round,
      table: Array.map(round.table, (card) => {
        if (card.id === fourth) {
          return Card.freeze(card, { through: 2 });
        }

        return card.kind === "Moon" ? Card.lock(card) : card;
      }),
    };

    const aimed = tapAll(held, choose(held, 1), [second]);

    assert.deepStrictEqual(
      isAttending.Choosing(aimed) ? Selection.candidates(held, aimed.plan) : [],
      Array.map(held.table, (card) => card.id)
    );
  });
});

describe("forced effects", () => {
  it("Wind opens the viewer but cannot skip an available target", () => {
    const round = tableOf([
      ["Wind", "Upright"],
      ["Spring", "Upright"],
      ["Star", "Turned"],
    ]);

    const wind = Option.getOrThrow(Round.findCard(round, first));
    assert.deepStrictEqual(
      Selection.tap(round, Selection.idle, direct(first)),
      Tapped.Attends({ attention: Attending.Consulting.make({ card: first }) })
    );
    assert.isTrue(Option.isNone(Selection.directMoves(round, wind)));
    assert.deepStrictEqual(
      Selection.readyMoves(round, choose(round, 1)),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Aim.make({ target: second }),
      ])
    );
  });

  it("Wind can score alone when no other card can tap", () => {
    const round = tableOf([
      ["Wind", "Upright"],
      ["Spring", "Turned"],
    ]);

    const wind = Option.getOrThrow(Round.findCard(round, first));
    assert.isFalse(Selection.hasOptions(round, wind));
    assert.deepStrictEqual(
      Selection.directMoves(round, wind),
      Option.some([cases.Turn.make({ card: first })])
    );
  });

  it("Flame keeps a Spring in a pair an older game could not otherwise afford", () => {
    const round = tableOf(
      [
        ["RedArrows", "Upright"],
        ["Star", "Turned"],
        ["Spring", "Turned"],
        ["Eye", "Turned"],
      ],
      { edition: "BeforeReturns", points: 1 }
    );

    const attention = tapAll(round, choose(round, 2), [second]);
    const moves = Option.getOrThrow(Selection.readyMoves(round, attention));
    assert.deepStrictEqual(Array.take(moves, 3), [
      cases.Turn.make({ card: first }),
      cases.Straighten.make({ target: third, payWith: [] }),
      cases.Straighten.make({ target: second, payWith: [] }),
    ]);
  });
});

describe("cards from the Bubble update", () => {
  const usesOf = (round: Round.Round) => {
    const card = Option.getOrThrow(Round.findCard(round, first));

    return {
      direct: Selection.directMoves(round, card),
      hasBoth: Selection.hasTwoUses(round, card),
      tilt: Selection.tiltMoves(round, card),
    };
  };

  const draw = Option.some([cases.DrawCard.make({ card: first })]);
  const tilt = Option.some([cases.Turn.make({ card: first })]);

  it("Cloud offers tilting and paying apart, and pays even once tilted", () => {
    const changes = { drawPile: ["Star"], points: 1 } as const;
    const upright = tableOf([["Cloud", "Upright"]], changes);
    const turned = tableOf([["Cloud", "Turned"]], changes);
    const poor = tableOf([["Cloud", "Upright"]], { ...changes, points: 0 });

    assert.deepStrictEqual(usesOf(upright), {
      direct: draw,
      hasBoth: true,
      tilt,
    });
    assert.deepStrictEqual(usesOf(turned), {
      direct: draw,
      hasBoth: false,
      tilt: Option.none(),
    });
    assert.deepStrictEqual(usesOf(poor), {
      direct: tilt,
      hasBoth: false,
      tilt,
    });
  });

  it("a card that reveals the deck opens before it is played", () => {
    for (const kind of ["Bubble", "Cloud", "Rain"] as const) {
      const round = tableOf([[kind, "Upright"]], { drawPile: ["Star"] });

      assert.deepStrictEqual(
        Selection.tap(round, Selection.idle, direct(first)),
        Tapped.Attends({
          attention: Attending.Consulting.make({ card: first }),
        })
      );
    }
  });

  it("Bubble is refused with no deck left, and Rain is not", () => {
    const bubble = tableOf([["Bubble", "Upright"]], { drawPile: [] });
    const rain = tableOf([["Rain", "Upright"]], { drawPile: [] });

    assert.deepStrictEqual(
      Selection.tap(bubble, Selection.idle, direct(first)),
      Tapped.Refuses({ card: first })
    );
    assert.deepStrictEqual(usesOf(rain).direct, tilt);
  });

  it("Broom only takes another tilted card", () => {
    const round = tableOf([
      ["Broom", "Upright"],
      ["Star", "Upright"],
      ["Eye", "Turned"],
      ["Star", "Turned"],
    ]);

    const attention = tapAll(round, choose(round, 1), [second, third]);

    assert.deepStrictEqual(
      Selection.readyMoves(round, attention),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Aim.make({ target: third }),
      ])
    );
  });

  it("Key pays the price for a card and can be tilted alone", () => {
    const round = tableOf(
      [
        ["Key", "Upright"],
        ["Star", "Turned"],
        ["Eye", "Turned"],
      ],
      { points: 3, price: 3 }
    );

    const attention = tapAll(round, choose(round, 1), [second]);

    assert.deepStrictEqual(
      Selection.readyMoves(round, attention),
      Option.some([
        cases.Turn.make({ card: first }),
        cases.Straighten.make({ payWith: [], target: second }),
      ])
    );
    assert.deepStrictEqual(
      usesOf(round).tilt,
      Option.some([
        cases.Turn.make({ card: first }),
        cases.StopStraightening.make({}),
      ])
    );
  });
});
