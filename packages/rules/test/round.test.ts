import { assert, describe, it } from "@effect/vitest";
import { Array, Option, pipe, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";

const { cases } = Move.MoveSchema;

const id = (position: number) => Card.IdSchema.make(position);

const turn = (card: number) => cases.Turn.make({ card: id(card) });

const free = (target: number) =>
  cases.StraightenFree.make({ target: id(target) });

const straighten = (target: number, payWith: readonly number[] = []) =>
  cases.Straighten.make({
    payWith: Array.map(payWith, id),
    target: id(target),
  });

const aim = (target: number) => cases.Aim.make({ target: id(target) });

const stop = cases.StopStraightening.make({});

const end = cases.EndTurn.make({});

const playAll = (
  order: readonly Card.Kind[],
  moves: readonly Move.Move[]
): Round.Round => {
  let round = Round.deal(order);

  for (const move of moves) {
    ({ round } = Result.getOrThrow(Round.play(round, move)));
  }

  return round;
};

const refusal = (round: Round.Round, move: Move.Move) =>
  pipe(
    Round.play(round, move),
    Result.getFailure,
    Option.map(({ _tag }) => _tag),
    Option.getOrNull
  );

const uprightOf = (round: Round.Round) =>
  Array.map(round.table, ({ upright }) => upright);

describe("each card", () => {
  it("Star gives 3 and does not tilt twice in a row", () => {
    const round = playAll(["Star", "Star", "Eye"], [turn(0)]);

    assert.strictEqual(round.points, 3);
    assert.strictEqual(refusal(round, turn(0)), "CannotTurn");
  });

  it("Eye gives 2 when tilted, or 3 if it ends the turn upright", () => {
    const order: Card.Kind[] = ["Eye", "Star", "Star"];

    assert.strictEqual(playAll(order, [turn(0), end]).points, 2);
    assert.strictEqual(playAll(order, [end]).points, 3);
  });

  it("an Eye tilted and straightened again gives both the 2 and the 3", () => {
    const round = playAll(
      ["Eye", "RedArrows", "Star"],
      [turn(0), turn(1), straighten(0), end]
    );

    assert.strictEqual(round.points, 2 - 1 + 3);
  });

  it("Flower counts tilted cards, including itself and the frozen ones", () => {
    const order: Card.Kind[] = ["Star", "Star", "Flower"];

    assert.strictEqual(playAll(order, [turn(2)]).points, 1);
    assert.strictEqual(playAll(order, [turn(0), turn(1), turn(2)]).points, 11);
  });

  it("Flame straightens up to two and pays with points", () => {
    const round = playAll(
      ["Star", "Star", "RedArrows"],
      [turn(0), turn(1), turn(2), straighten(0), straighten(1)]
    );

    assert.strictEqual(round.points, 6 - 1 - 2);
    assert.deepStrictEqual(uprightOf(round), [true, true, false]);
    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });

  it("Bow straightens another card and leaves the price alone", () => {
    const round = playAll(["Star", "Eye", "Arch"], [turn(0), turn(2), aim(0)]);

    assert.strictEqual(round.points, 3);
    assert.strictEqual(round.price, 1);
    assert.deepStrictEqual(uprightOf(round), [true, true, false]);
    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });

  it("Bow does not straighten another Bow, and tilts all the same", () => {
    const order: Card.Kind[] = ["Star", "Arch", "Arch"];
    const alone = playAll(order, [turn(1), turn(2)]);
    const chosen = playAll(order, [turn(1), turn(0), turn(2)]);

    assert.deepStrictEqual(uprightOf(alone), [true, false, false]);
    assert.isTrue(Round.PhaseSchema.guards.Playing(alone.phase));
    assert.strictEqual(refusal(chosen, aim(1)), "CannotAim");
    assert.isNull(refusal(chosen, aim(0)));
  });

  it("Sprout straightens up to two and freezes tilted cards", () => {
    const round = playAll(
      ["Star", "Eye", "GreenArrows"],
      [turn(0), turn(1), turn(2), straighten(0, [1])]
    );

    assert.strictEqual(round.points, 5);
    assert.deepStrictEqual(uprightOf(round), [true, false, false]);
    assert.deepStrictEqual(
      Array.map(round.table, (card) => Card.isFrozen(card, 1)),
      [false, true, false]
    );
  });
});

describe("what is not allowed", () => {
  const afterRedArrows = playAll(
    ["Star", "Star", "RedArrows"],
    [turn(0), turn(2)]
  );

  it("a card does not straighten itself or an upright one", () => {
    assert.strictEqual(
      refusal(afterRedArrows, straighten(2)),
      "CannotStraighten"
    );
    assert.strictEqual(
      refusal(afterRedArrows, straighten(1)),
      "CannotStraighten"
    );
  });

  it("no tilting another or ending the turn halfway through straightening", () => {
    assert.strictEqual(refusal(afterRedArrows, turn(1)), "WrongPhase");
    assert.strictEqual(refusal(afterRedArrows, end), "WrongPhase");
  });

  it("without points to pay, Flame offers no choice", () => {
    const round = playAll(["RedArrows", "Star", "Star"], [turn(0)]);

    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });

  it("the exact price is paid, with distinct and valid cards", () => {
    const round = playAll(
      ["Star", "Star", "GreenArrows"],
      [turn(0), turn(2), straighten(0, [2]), turn(0), turn(1)]
    );

    const unpaid = playAll(["Star", "Eye", "GreenArrows"], [turn(0), turn(2)]);

    assert.strictEqual(round.points, 9);
    assert.strictEqual(refusal(unpaid, straighten(0, [])), "WrongPayment");
    assert.strictEqual(refusal(unpaid, straighten(0, [1, 2])), "WrongPayment");
    assert.strictEqual(refusal(unpaid, straighten(0, [2, 2])), "WrongPayment");
  });
});

describe("the price", () => {
  it("is shared by the table, goes up one at a time and returns to 1", () => {
    const beforeEnd = playAll(
      ["Star", "RedArrows", "GreenArrows"],
      [turn(0), turn(1), straighten(0), turn(0), turn(2)]
    );

    assert.strictEqual(beforeEnd.price, 2);
    assert.strictEqual(refusal(beforeEnd, straighten(0, [1])), "WrongPayment");

    const after = playAll(
      ["Star", "RedArrows", "Star", "Eye"],
      [turn(0), turn(1), straighten(0), end]
    );

    assert.strictEqual(after.price, 1);
  });

  it("does not force straightening the second one", () => {
    const round = playAll(
      ["Star", "Star", "RedArrows"],
      [turn(0), turn(1), turn(2), straighten(0), stop, end]
    );

    assert.strictEqual(round.points, 5);
  });

  it("does not count the free card", () => {
    const round = playAll(
      ["Star", "Star", "Eye", "Eye"],
      [turn(0), end, free(0)]
    );

    assert.strictEqual(round.price, 1);
    assert.deepStrictEqual(uprightOf(round), [true, true, true, true]);
  });
});

describe("the free card", () => {
  it("is mandatory if any tilted card can be straightened", () => {
    const round = playAll(["Star", "Star", "Eye", "Eye"], [turn(0), end]);

    assert.isTrue(Round.PhaseSchema.guards.ChoosingFree(round.phase));
    assert.strictEqual(refusal(round, turn(1)), "WrongPhase");
    assert.strictEqual(refusal(round, free(1)), "CannotStraighten");
  });

  it("is skipped if there is none", () => {
    const round = playAll(["Star", "Star", "Eye", "Eye"], [end]);

    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });
});

describe("freezing", () => {
  // Turn 1: the Eye (1) gets frozen to straighten the Star (0).
  const frozen = [turn(0), turn(1), turn(2), straighten(0, [1]), end];

  const order: Card.Kind[] = [
    "Star",
    "Eye",
    "GreenArrows",
    "RedArrows",
    "Star",
  ];

  it("lasts until the next turn ends, for the free card too", () => {
    const second = playAll(order, frozen);

    assert.strictEqual(refusal(second, free(1)), "CannotStraighten");

    const paying = playAll(order, [...frozen, free(2), turn(0), turn(3)]);

    assert.strictEqual(refusal(paying, straighten(1)), "CannotStraighten");
    assert.isNull(refusal(paying, straighten(0)));
  });

  it("lifts when the turn after that starts", () => {
    const third = playAll(order, [...frozen, free(2), end]);

    assert.isNull(refusal(third, free(1)));
  });

  it("costs no points, not even on the last turn", () => {
    const quiet: Card.Kind[] = [
      "Star",
      "Star",
      "GreenArrows",
      "RedArrows",
      "Arch",
      "Flower",
    ];

    const lastTurn = playAll(quiet, [
      end,
      end,
      end,
      turn(0),
      turn(2),
      straighten(0, [2]),
      end,
    ]);

    const thirdTurn = playAll(quiet, [
      end,
      end,
      turn(0),
      turn(2),
      straighten(0, [2]),
      end,
      end,
    ]);

    assert.strictEqual(lastTurn.points, 3);
    assert.strictEqual(thirdTurn.points, 3);
  });
});

describe("a whole round", () => {
  it("matches the count done by hand", () => {
    const order: Card.Kind[] = [
      "Star",
      "Eye",
      "RedArrows",
      "Flower",
      "Arch",
      "GreenArrows",
      "Star",
      "Eye",
    ];

    // 3 (Star) - 1 (price) + 3 (Star) + 3 (upright Eye) = 8
    const first = [turn(0), turn(2), straighten(0), turn(0), end];

    // Free: the Star. 8 + 3 + 2 (Eye) + 6 (Flower, all 4 tilted) = 19
    const second = [free(0), turn(0), turn(1), turn(3), end];

    // Free: the Eye. Bow straightens the Flower.
    // 19 + 2 (Eye) + 7 (Flower, all 5 tilted) = 28
    const third = [free(1), turn(1), turn(4), aim(3), turn(3), end];

    // Free: the Flower. Sprout straightens the Star by freezing 1 and the Eye
    // by freezing 2.
    // 28 + 3 + 5 (Flower) + 3 (upright Eye) = 39
    const fourth = [
      free(3),
      turn(5),
      straighten(0, [2]),
      straighten(1, [4, 5]),
      turn(0),
      turn(3),
      end,
    ];

    const afterThree = [...first, ...second, ...third];

    assert.strictEqual(playAll(order, first).points, 8);
    assert.strictEqual(playAll(order, [...first, ...second]).points, 19);
    assert.strictEqual(playAll(order, afterThree).points, 28);

    const finished = playAll(order, [...afterThree, ...fourth]);

    assert.strictEqual(finished.points, 39);
    assert.isTrue(Round.PhaseSchema.guards.Finished(finished.phase));
  });
});
