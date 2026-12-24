import { assert, describe, it } from "@effect/vitest";
import { Array, Option, pipe, Result, Schema } from "effect";

import * as Activation from "../src/activation.ts";
import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";

const { cases } = Move.MoveSchema;

const { Happened } = Round;

const id = (position: number) => Card.IdSchema.make(position);

const turn = (card: number) => cases.Turn.make({ card: id(card) });

const aim = (target: number) => cases.Aim.make({ target: id(target) });

const free = (target: number) =>
  cases.StraightenFree.make({ target: id(target) });

const straighten = (target: number, payWith: readonly number[] = []) =>
  cases.Straighten.make({
    payWith: Array.map(payWith, id),
    target: id(target),
  });

const end = cases.EndTurn.make({});

const stepOf = (round: Round.Round, move: Move.Move) =>
  Result.getOrThrow(Round.play(round, move));

const playAll = (round: Round.Round, moves: readonly Move.Move[]) =>
  Array.reduce(moves, round, (current, move) => stepOf(current, move).round);

type Pose = "frozen" | "locked" | "tilted" | "upright";

const posed: Record<Pose, (card: Card.Card) => Card.Card> = {
  frozen: (card) => Card.freeze({ ...card, upright: false }, { through: 1 }),
  locked: (card) => Card.lock({ ...card, upright: false }),
  tilted: (card) => ({ ...card, upright: false }),
  upright: (card) => card,
};

const isKind = Schema.is(Card.KindSchema);

const tableOf = (
  cards: readonly (Card.Kind | readonly [Card.Kind, Pose])[],
  changes: Partial<Round.Round> = {}
): Round.Round => ({
  ...Round.deal([]),
  arrivals: cards.length,
  table: Array.map(cards, (card, index) => {
    const [kind, pose] = isKind(card) ? ([card, "upright"] as const) : card;

    return posed[pose](Card.arrive(kind, index));
  }),
  ...changes,
});

const uprightIds = (round: Round.Round) =>
  pipe(
    round.table,
    Array.filter(({ upright }) => upright),
    Array.map((card) => Number(card.id))
  );

const reactionsOf = ({ happenings }: Round.Step) =>
  pipe(
    happenings,
    Array.filter(Happened.$is("Reacted")),
    Array.map(({ card, points }) => [Number(card), points] as const)
  );

describe("the passive cards, when tilted", () => {
  it.each([
    ["Bell", 3],
    ["Lantern", 4],
    ["Yoyo", 2],
    ["Igloo", 3],
  ] as const)("%s scores %i, which Cherry doubles", (kind, points) => {
    assert.strictEqual(playAll(tableOf([kind]), [turn(0)]).points, points);
    assert.strictEqual(
      playAll(tableOf([kind], { multiplier: 2 }), [turn(0)]).points,
      points * 2
    );
  });
});

describe("Bell", () => {
  it.each(["upright", "tilted", "frozen", "locked"] as const)(
    "scores 1 while %s when another card is straightened",
    (pose) => {
      const start = tableOf([["Bell", pose], "Arch", ["Star", "tilted"]]);

      assert.strictEqual(playAll(start, [turn(1), aim(2)]).points, 1);
    }
  );

  it("counts the free one, but not itself", () => {
    const start = tableOf([
      ["Bell", "tilted"],
      ["Star", "tilted"],
    ]);

    assert.strictEqual(playAll(start, [end, free(1)]).points, 1);
    assert.strictEqual(playAll(start, [end, free(0)]).points, 0);
  });

  it("pays for the next card in the same activation", () => {
    const start = tableOf(
      ["Bell", "RedArrows", ["Star", "tilted"], ["Eye", "tilted"]],
      { points: 2 }
    );

    const after = playAll(start, [turn(1), straighten(2), straighten(3)]);

    assert.strictEqual(after.points, 2 - 1 + 1 - 2 + 1);
    assert.deepStrictEqual(uprightIds(after), [0, 2, 3]);
  });

  it("does not ring once Mouth has removed it, nor for cards that arrive", () => {
    const eaten = tableOf(["Bell", "Mouth", ["Star", "tilted"]]);
    const poured = tableOf(["Bell", "Bubble"], { drawPile: ["Star", "Star"] });

    assert.strictEqual(playAll(eaten, [turn(1), straighten(2, [0])]).points, 4);
    assert.strictEqual(playAll(poured, [turn(1)]).points, 0);
  });
});

describe("Lantern", () => {
  it("scores 1 for each other card tilted while it is upright", () => {
    const start = tableOf(["Lantern", "Star", "Star"]);

    assert.strictEqual(
      playAll(start, [turn(1), turn(2)]).points,
      3 + 1 + 3 + 1
    );
    assert.strictEqual(playAll(start, [turn(0), turn(1)]).points, 4 + 3);
  });

  it("counts Wind and the card Wind tilts, unless that is Lantern", () => {
    const start = tableOf(["Lantern", "Wind", "Star"]);

    assert.strictEqual(playAll(start, [turn(1), aim(2)]).points, 1 + 1 + 6);
    assert.strictEqual(playAll(start, [turn(1), aim(0)]).points, 1 + 6);
  });

  it("does not count cards that arrive tilted, nor those there before it", () => {
    const rain = tableOf(["Lantern", "Rain"], { drawPile: ["Star", "Star"] });
    const bubble = tableOf(["Bubble"], { drawPile: ["Lantern"] });

    assert.strictEqual(playAll(rain, [turn(1)]).points, 1 + 1);
    assert.strictEqual(playAll(bubble, [turn(0)]).points, 0);
  });

  it("scores under ice while upright", () => {
    const start = tableOf(["Lantern", "Star"]);

    const frozen = {
      ...start,
      table: Array.map(start.table, (card) =>
        card.kind === "Lantern" ? Card.freeze(card, { through: 1 }) : card
      ),
    };

    assert.strictEqual(playAll(frozen, [turn(1)]).points, 3 + 1);
  });

  it("gives Flame the point it needs to straighten", () => {
    const start = tableOf(["Lantern", "RedArrows", ["Star", "tilted"]]);
    const after = playAll(start, [turn(1), straighten(2)]);

    assert.strictEqual(after.points, 0);
    assert.deepStrictEqual(uprightIds(after), [0, 2]);
  });
});

describe("Yoyo", () => {
  it("follows another card up, for free, for every way of straightening", () => {
    const bow = playAll(
      tableOf([["Yoyo", "tilted"], "Arch", ["Star", "tilted"]]),
      [turn(1), aim(2)]
    );

    const freed = playAll(
      tableOf([
        ["Yoyo", "tilted"],
        ["Star", "tilted"],
      ]),
      [end, free(1)]
    );

    const wave = playAll(
      tableOf(
        [
          ["Yoyo", "tilted"],
          ["Wave", "tilted"],
        ],
        { points: 1 }
      ),
      [cases.StraightenItself.make({ card: id(1) })]
    );

    assert.deepStrictEqual(uprightIds(bow), [0, 2]);
    assert.strictEqual(bow.price, 1);
    assert.deepStrictEqual(uprightIds(freed), [0, 1]);
    assert.strictEqual(freed.price, 1);
    assert.deepStrictEqual(uprightIds(wave), [0, 1]);
    assert.strictEqual(wave.price, 2);
    assert.strictEqual(wave.points, 1 - 1 + 1);
  });

  it.each(["frozen", "locked"] as const)("stays down while %s", (pose) => {
    const after = playAll(
      tableOf([["Yoyo", pose], "Arch", ["Star", "tilted"]]),
      [turn(1), aim(2)]
    );

    assert.deepStrictEqual(uprightIds(after), [2]);
  });

  it("does not rise when Sprout freezes it to pay for the other card", () => {
    const after = playAll(
      tableOf([["Yoyo", "tilted"], "GreenArrows", ["Star", "tilted"]]),
      [turn(1), straighten(2, [0])]
    );

    assert.deepStrictEqual(uprightIds(after), [2]);
  });

  it("two of them stand up once each, however one of them is straightened", () => {
    const start = tableOf(["Arch", ["Yoyo", "tilted"], ["Yoyo", "tilted"]]);
    const step = stepOf(playAll(start, [turn(0)]), aim(1));

    assert.deepStrictEqual(step.happenings, [
      Happened.Straightened({ card: id(1) }),
      Happened.Rebounded({ card: id(2) }),
    ]);
    assert.strictEqual(playAll(step.round, [turn(1), turn(2)]).points, 4);
    assert.deepStrictEqual(
      uprightIds(playAll(step.round, [turn(1), turn(2)])),
      []
    );
  });

  it("rings Bell too, once for each card that stands up", () => {
    const start = tableOf([
      "Bell",
      "Arch",
      ["Star", "tilted"],
      ["Yoyo", "tilted"],
      ["Yoyo", "tilted"],
    ]);

    const step = stepOf(playAll(start, [turn(1)]), aim(2));

    assert.deepStrictEqual(reactionsOf(step), [[0, 3]]);
  });
});

describe("Igloo", () => {
  it("scores 3 when another card freezes or is locked, but not for itself", () => {
    const lightning = tableOf(["Igloo", "Lightning"]);
    const spider = tableOf(["Igloo", "Spider", "Star"]);

    assert.strictEqual(playAll(lightning, [turn(1)]).points, 7 + 3);
    assert.strictEqual(playAll(spider, [turn(1), aim(2)]).points, 6 + 3);
    assert.strictEqual(playAll(spider, [turn(1), aim(0)]).points, 6);
  });

  it("does not count ice on ice, nor a lock on a lock", () => {
    const ice = tableOf(
      [
        "Igloo",
        "GreenArrows",
        ["Star", "tilted"],
        ["Eye", "frozen"],
        ["Sun", "tilted"],
      ],
      { price: 2 }
    );

    const lock = tableOf(["Igloo", "Spider", ["Star", "locked"]]);

    assert.strictEqual(
      playAll(ice, [turn(1), straighten(2, [3, 4])]).points,
      3
    );
    assert.strictEqual(playAll(lock, [turn(1), aim(2)]).points, 6);
  });

  it("counts a lock on a frozen card, and ice on a locked one", () => {
    const lock = tableOf(["Igloo", "Spider", ["Star", "frozen"]]);

    const ice = tableOf([
      "Igloo",
      "GreenArrows",
      ["Star", "tilted"],
      ["Eye", "locked"],
    ]);

    assert.strictEqual(playAll(lock, [turn(1), aim(2)]).points, 6 + 3);
    assert.strictEqual(playAll(ice, [turn(1), straighten(2, [3])]).points, 3);
  });

  it("adds up what one payment freezes, leaving itself out", () => {
    const start = tableOf(["Igloo", "GreenArrows", ["Star", "tilted"], "Eye"], {
      price: 3,
    });

    const step = stepOf(playAll(start, [turn(1)]), straighten(2, [0, 1, 3]));

    assert.deepStrictEqual(reactionsOf(step), [[0, 6]]);
  });
});

describe("reactions", () => {
  it("come after everything else, and leave Cherry waiting", () => {
    const start = tableOf(
      ["Bell", "Arch", ["Spring", "tilted"], ["Yoyo", "tilted"]],
      { multiplier: 2 }
    );

    const step = stepOf(playAll(start, [turn(1)]), aim(2));

    assert.deepStrictEqual(step.happenings, [
      Happened.Straightened({ card: id(2) }),
      Happened.Scored({ card: id(2), points: 4 }),
      Happened.Rebounded({ card: id(3) }),
      Happened.Reacted({ card: id(0), kind: "Bell", points: 2, times: 2 }),
    ]);
    assert.strictEqual(step.round.points, 4 + 2);
    assert.strictEqual(step.round.multiplier, 2);
  });

  it("of two copies count each other", () => {
    const bells = tableOf(["Arch", ["Bell", "tilted"], ["Bell", "tilted"]]);
    const lanterns = tableOf(["Lantern", "Lantern"]);

    const igloos = tableOf(
      ["GreenArrows", "Igloo", "Igloo", ["Star", "tilted"]],
      { price: 2 }
    );

    assert.strictEqual(playAll(bells, [turn(0), aim(1)]).points, 1);
    assert.strictEqual(playAll(lanterns, [turn(0)]).points, 4 + 1);
    assert.strictEqual(
      playAll(igloos, [turn(0), straighten(3, [1, 2])]).points,
      3 + 3
    );
  });

  it("do not happen when the turn ends", () => {
    const step = stepOf(
      tableOf(["Bell", "Lantern", ["Yoyo", "tilted"], "Igloo"], {
        drawPile: ["Star"],
      }),
      end
    );

    assert.deepStrictEqual(step.happenings, [
      Happened.Arrived({ card: id(4) }),
    ]);
  });
});

const choicesOf = (round: Round.Round) =>
  pipe(
    Array.take(round.table, 1),
    Array.flatMap((card) => Activation.choices(round, card)),
    Array.map(({ maybeObstacle }) =>
      Option.getOrNull(Option.map(maybeObstacle, ({ _tag }) => _tag))
    )
  );

/** What stops the first card from straightening two. */
const pairObstacles = (round: Round.Round) =>
  pipe(
    Array.take(round.table, 1),
    Array.flatMap((card) => Activation.choices(round, card)),
    Array.drop(1),
    Array.map(({ maybeObstacle }) => maybeObstacle)
  );

const short = (needed: number, points: number) => [
  Option.some(Activation.Obstructed.FewPoints({ needed, points })),
];

describe("choosing with passive cards on the table", () => {
  it("counts the point Lantern gives for tilting Flame", () => {
    const start = tableOf(["RedArrows", "Lantern", ["Star", "tilted"]]);

    assert.deepStrictEqual(choicesOf(start), [null, "FewTargets"]);
  });

  it("offers the same with the card already tilted, as its large copy shows", () => {
    const tilted = tableOf(
      [
        ["RedArrows", "tilted"],
        ["Star", "tilted"],
        ["Eye", "tilted"],
      ],
      { points: 3 }
    );

    assert.deepStrictEqual(choicesOf(tilted), [null, null]);
  });

  it("says what the other cards add to pay for it", () => {
    const start = tableOf(
      ["RedArrows", "Lantern", "Bell", ["Star", "tilted"], ["Eye", "tilted"]],
      { points: 1 }
    );

    const plan = Activation.start(id(0), 2);

    assert.deepStrictEqual(choicesOf(start), [null, null]);
    assert.deepStrictEqual(Activation.requiredFirsts(start, plan), []);
    assert.strictEqual(Activation.pointsFromOthers(start, plan), 1);
    assert.strictEqual(
      Activation.pointsFromOthers(start, {
        ...plan,
        targets: [id(3), id(4)],
      }),
      3
    );
  });

  it("asks for no first card when Bell pays for any two", () => {
    const start = tableOf(
      ["RedArrows", ["Bell", "tilted"], ["Star", "tilted"]],
      { points: 2 }
    );

    const plan = Activation.fill(start, Activation.start(id(0), 2));

    assert.deepStrictEqual(Activation.requiredFirsts(start, plan), []);
    assert.isTrue(Activation.isComplete(start, plan));
    assert.deepStrictEqual(Option.getOrThrow(Activation.moves(start, plan)), [
      turn(0),
      straighten(2),
      straighten(1),
    ]);
  });

  it.each([
    { cards: ["Star", "Eye"], needed: 3 },
    { cards: ["Star", "Eye", "Bell"], needed: 2 },
    { cards: ["Star", "Spring"], needed: 1 },
  ] as const)(
    "says how many points are really needed with $cards tilted",
    ({ cards, needed }) => {
      const withLantern = (lantern: Pose, points: number) =>
        tableOf(
          [
            "RedArrows",
            ["Lantern", lantern],
            ...Array.map(cards, (kind) => [kind, "tilted"] as const),
          ],
          { points }
        );

      // Lantern scores for Flame, and frozen on its side it does nothing.
      assert.deepStrictEqual(
        pairObstacles(withLantern("frozen", needed - 1)),
        short(needed, needed - 1)
      );
      assert.deepStrictEqual(pairObstacles(withLantern("frozen", needed)), [
        Option.none(),
      ]);
      assert.deepStrictEqual(
        pairObstacles(withLantern("upright", needed - 1)),
        [Option.none()]
      );

      if (needed > 1) {
        assert.deepStrictEqual(
          pairObstacles(withLantern("upright", needed - 2)),
          short(needed - 1, needed - 2)
        );
      }
    }
  );

  it("does not take two Yoyos: one brings the other up", () => {
    const yoyos = [
      ["Yoyo", "tilted"],
      ["Yoyo", "tilted"],
    ] as const;

    const pair = tableOf(["RedArrows", ...yoyos], { points: 9 });

    const withStar = tableOf(["GreenArrows", ...yoyos, ["Star", "tilted"]]);
    const plan = Activation.start(id(0), 2);

    assert.deepStrictEqual(choicesOf(pair), [null, "FewTargets"]);
    assert.deepStrictEqual(
      Activation.targetOptions(withStar, { ...plan, targets: [id(1)] }),
      [id(3)]
    );
  });

  it("straightens Yoyo before the other target, whatever the order chosen", () => {
    const start = tableOf(
      ["RedArrows", ["Star", "tilted"], ["Yoyo", "tilted"]],
      { points: 3 }
    );

    const moves = Activation.moves(start, {
      ...Activation.start(id(0), 2),
      targets: [id(1), id(2)],
    });

    assert.deepStrictEqual(Option.getOrThrow(moves), [
      turn(0),
      straighten(2),
      straighten(1),
    ]);
  });

  it("lets Yoyo follow the first target before it pays for the second", () => {
    const start = tableOf([
      "GreenArrows",
      ["Yoyo", "tilted"],
      ["Star", "tilted"],
      ["Eye", "tilted"],
      "Sun",
    ]);

    const moves = Activation.moves(start, {
      ...Activation.start(id(0), 2),
      payWith: Array.map([1, 0, 4], id),
      targets: Array.map([2, 3], id),
    });

    assert.deepStrictEqual(
      uprightIds(playAll(start, Option.getOrThrow(moves))),
      [1, 2, 3, 4]
    );
  });
});
