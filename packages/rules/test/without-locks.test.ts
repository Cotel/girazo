import { assert, describe, it } from "@effect/vitest";
import { Array, Option, pipe, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";

const { cases } = Move.MoveSchema;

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

const playAll = (round: Round.Round, moves: readonly Move.Move[]) =>
  Array.reduce(
    moves,
    round,
    (current, move) => Result.getOrThrow(Round.play(current, move)).round
  );

const refusal = (round: Round.Round, move: Move.Move) =>
  pipe(
    Round.play(round, move),
    Result.getFailure,
    Option.map(({ _tag }) => _tag),
    Option.getOrNull
  );

/** The cards listed in `tilted` were already so when the turn started. */
const tableOf = (
  kinds: readonly Card.Kind[],
  {
    tilted = [],
    ...changes
  }: Partial<Round.Round> & { readonly tilted?: readonly number[] } = {}
): Round.Round => ({
  ...Round.deal([]),
  arrivals: kinds.length,
  table: Array.map(kinds, (kind, index) => ({
    ...Card.arrive(kind, index),
    upright: !Array.contains(tilted, index),
  })),
  ...changes,
});

const iceOf = (round: Round.Round, card: number) =>
  Option.flatMap(Round.findCard(round, id(card)), (found) => found.maybeFreeze);

/** What tilting a card adds after some moves, and what it promised before. */
const worthAfter = (
  start: Round.Round,
  moves: readonly Move.Move[],
  card: number
) => {
  const before = playAll(start, moves);

  const promised = Option.map(Round.findCard(before, id(card)), (found) =>
    Round.pointsForTurning(before, found)
  );

  const gained = playAll(before, [turn(card)]).points - before.points;

  assert.deepStrictEqual(promised, Option.some(gained));

  return gained;
};

describe("Lightning", () => {
  it("scores 3, and 1 more for each card already tilted this turn", () => {
    const start = tableOf(["Lightning", "Star", "Eye", "Sun"]);

    assert.strictEqual(worthAfter(start, [], 0), 3);
    assert.strictEqual(worthAfter(start, [turn(1)], 0), 4);
    assert.strictEqual(worthAfter(start, [turn(1), turn(2), turn(3)], 0), 6);
  });

  it("neither freezes nor ends the turn", () => {
    const round = playAll(tableOf(["Lightning", "Star"]), [turn(0), turn(1)]);

    assert.deepStrictEqual(iceOf(round, 0), Option.none());
    assert.isNull(refusal(playAll(round, [end]), free(0)));
  });

  it("counts once a card tilted twice, even if it stands again", () => {
    const start = tableOf(["Lightning", "Star", "RedArrows", "Arch"], {
      points: 9,
    });

    const again = [turn(1), turn(2), straighten(1)];

    // Star and Flame; and then Bow, whatever Star did meanwhile.
    assert.strictEqual(worthAfter(start, again, 0), 3 + 2);
    assert.strictEqual(
      worthAfter(start, [...again, turn(1), turn(3), aim(1)], 0),
      3 + 3
    );
  });

  it("used again counts itself, but only once", () => {
    const start = tableOf(["Lightning", "Arch", "Arch"]);
    const again = [turn(0), turn(1), aim(0)];

    assert.strictEqual(worthAfter(start, again, 0), 3 + 2);
    assert.strictEqual(
      worthAfter(start, [...again, turn(0), turn(2), aim(0)], 0),
      3 + 3
    );
  });

  it("counts another Lightning, clones and cards of this turn only", () => {
    const start = tableOf(["Lightning", "Lightning", "Butterfly", "Spark"]);
    const cloned = [turn(1), turn(2), aim(1)];

    assert.strictEqual(worthAfter(start, [turn(1)], 0), 3 + 1);
    // The clone counts apart from the card it copies, once tilted.
    assert.strictEqual(worthAfter(start, cloned, 0), 3 + 2);
    assert.strictEqual(worthAfter(start, [...cloned, turn(4)], 0), 3 + 3);
    assert.strictEqual(worthAfter(start, [turn(3), turn(4)], 0), 3 + 2);
  });

  it("counts cards that have left the table", () => {
    const eaten = tableOf(["Lightning", "Star", "Mouth", "Eye"], {
      tilted: [3],
    });

    const burst = tableOf(["Lightning", "Bubble"], { drawPile: ["Eye"] });

    assert.strictEqual(
      worthAfter(eaten, [turn(1), turn(2), straighten(3, [1])], 0),
      3 + 2
    );
    assert.strictEqual(worthAfter(burst, [turn(1)], 0), 3 + 1);
  });

  it("counts the card Wind tilts, but not those that arrive or were tilted", () => {
    const wind = tableOf(["Lightning", "Wind", "Star"]);

    const still = tableOf(["Lightning", "Rain", "Eye"], {
      drawPile: ["Star", "Star"],
      tilted: [2],
    });

    assert.strictEqual(worthAfter(wind, [turn(1), aim(2)], 0), 3 + 2);
    assert.strictEqual(worthAfter(still, [turn(1)], 0), 3 + 1);
  });

  it("has no limit in the nine cards that fit on the table", () => {
    const start = tableOf([
      "Lightning",
      "Broom",
      "Spark",
      "Star",
      "Star",
      "Star",
      "Star",
      "Star",
      "Star",
    ]);

    const six = Array.map([3, 4, 5, 6, 7, 8], turn);

    // Broom makes room for the Star that Spark creates, which is the ninth.
    assert.strictEqual(
      worthAfter(start, [...six, turn(1), aim(3), turn(2), turn(9)], 0),
      3 + 9
    );
  });

  it("starts counting again each turn", () => {
    const start = tableOf(["Lightning", "Star", "Eye"]);

    assert.strictEqual(
      worthAfter(start, [turn(1), turn(2), end, free(1)], 0),
      3
    );
  });

  it("has all of it multiplied by Cherry, which counts too", () => {
    const start = tableOf(["Lightning", "Cherry", "Star", "Cherry"]);

    assert.strictEqual(worthAfter(start, [turn(2), turn(1)], 0), 2 * (3 + 2));
    assert.strictEqual(
      worthAfter(start, [turn(2), turn(1), turn(3)], 0),
      4 * (3 + 3)
    );
  });
});

describe("Spider", () => {
  it("freezes any other card until the next turn ends, and scores 6", () => {
    const start = tableOf(["Spider", "Star", "Eye"], { tilted: [2] });

    for (const target of [1, 2]) {
      const round = playAll(start, [turn(0), aim(target)]);

      assert.strictEqual(round.points, 6);
      assert.deepStrictEqual(iceOf(round, target), Option.some({ through: 2 }));
      assert.isTrue(Array.every(round.table, ({ isLocked }) => !isLocked));
    }

    const upright = playAll(start, [turn(0), aim(1)]);
    const second = playAll(upright, [end, free(2)]);
    const third = playAll(second, [end]);

    assert.strictEqual(refusal(upright, turn(1)), "CannotTurn");
    assert.strictEqual(refusal(second, turn(1)), "CannotTurn");
    assert.isNull(refusal(playAll(third, [free(0)]), turn(1)));
  });

  it("renews the ice of a frozen card, without adding to it", () => {
    const second = playAll(tableOf(["Spider", "Star"]), [
      turn(0),
      aim(1),
      end,
      free(0),
      turn(0),
      aim(1),
    ]);

    assert.strictEqual(second.points, 6 + 6);
    assert.deepStrictEqual(iceOf(second, 1), Option.some({ through: 3 }));
  });

  it("may freeze a clone", () => {
    const round = playAll(tableOf(["Spider", "Butterfly", "Star"]), [
      turn(1),
      aim(2),
      turn(0),
      aim(3),
    ]);

    assert.isTrue(Option.isSome(iceOf(round, 3)));
  });

  it("scores with no other card, but not if it is only tilted", () => {
    const only = playAll(tableOf(["Spider", "Star"]), [
      turn(0),
      cases.StopStraightening.make({}),
    ]);

    assert.strictEqual(playAll(tableOf(["Spider"]), [turn(0)]).points, 6);
    assert.strictEqual(only.points, 0);
    assert.deepStrictEqual(iceOf(only, 1), Option.none());
  });
});

describe("Moon", () => {
  it("scores 2, and 2 more for each card it thaws where it stands", () => {
    const start = tableOf(["Spider", "Star", "Moon", "GreenArrows", "Eye"], {
      tilted: [4],
    });

    const frozen = playAll(start, [
      turn(0),
      aim(1),
      turn(3),
      straighten(4, [4]),
      cases.StopStraightening.make({}),
    ]);

    const thawed = playAll(frozen, [turn(2)]);

    assert.strictEqual(thawed.points - frozen.points, 2 + 2 * 2);
    assert.deepStrictEqual(Round.heldCards(thawed), []);
    assert.deepStrictEqual(
      Array.map(thawed.table, ({ upright }) => upright),
      [false, true, false, false, true]
    );
  });
});
