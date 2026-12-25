import { assert, describe, it } from "@effect/vitest";
import { Array, Option, pipe, Result, Schema } from "effect";

import * as Activation from "../src/activation.ts";
import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import { choose } from "./best-score.ts";

const { cases } = Move.MoveSchema;

const { Happened } = Round;

const id = (position: number) => Card.IdSchema.make(position);

const turn = (card: number) => cases.Turn.make({ card: id(card) });

const aim = (target: number) => cases.Aim.make({ target: id(target) });

const straighten = (target: number, payWith: readonly number[] = []) =>
  cases.Straighten.make({
    payWith: Array.map(payWith, id),
    target: id(target),
  });

const stop = cases.StopStraightening.make({});

const stepOf = (round: Round.Round, move: Move.Move) =>
  Result.getOrThrow(Round.play(round, move));

const playAll = (round: Round.Round, moves: readonly Move.Move[]) =>
  Array.reduce(moves, round, (current, move) => stepOf(current, move).round);

type Placed = Card.Kind | readonly [Card.Kind, "tilted"];

const isKind = Schema.is(Card.KindSchema);

const tableOf = (
  cards: readonly Placed[],
  changes: Partial<Round.Round> = {}
): Round.Round => ({
  ...Round.deal([]),
  arrivals: cards.length,
  table: Array.map(cards, (card, index) =>
    isKind(card)
      ? Card.arrive(card, index)
      : { ...Card.arrive(card[0], index), upright: false }
  ),
  ...changes,
});

const totalsOf = (round: Round.Round) =>
  pipe(
    Array.take(round.table, 1),
    Array.flatMap((card) => Activation.choices(round, card)),
    Array.map(({ maybeObstacle, total }) => [
      total,
      Option.getOrNull(maybeObstacle),
    ])
  );

const planOf = (
  targets: readonly number[],
  payWith: readonly number[] = []
): Activation.Plan => ({
  amount: targets.length,
  payWith: Array.map(payWith, id),
  source: id(0),
  targets: Array.map(targets, id),
});

const carryOut = (round: Round.Round, plan: Activation.Plan) =>
  Option.map(Activation.moves(round, plan), (moves) => playAll(round, moves));

describe("an activation pays, moves every card and then scores", () => {
  it("counts for Top the Yoyo that follows it", () => {
    const start = tableOf(
      ["RedArrows", "Eye", ["Top", "tilted"], ["Yoyo", "tilted"]],
      { points: 4 }
    );

    const after = carryOut(start, planOf([2]));

    assert.strictEqual(Option.getOrThrow(after).points, 4 - 1 + 3 * 2);
  });

  it("counts for each Top the other one that rises with it", () => {
    const start = tableOf(
      ["RedArrows", "Eye", ["Top", "tilted"], ["Top", "tilted"]],
      { points: 4 }
    );

    const after = carryOut(start, planOf([2, 3]));

    assert.strictEqual(Option.getOrThrow(after).points, 4 - 3 + 6 + 6);
  });

  it("does not pay for the second card with what the first one scores", () => {
    const start = tableOf(
      ["RedArrows", ["Spring", "tilted"], ["Star", "tilted"]],
      { points: 1 }
    );

    assert.deepStrictEqual(totalsOf(start), [
      [1, null],
      [3, Activation.Obstructed.FewPoints({ needed: 3, points: 1 })],
    ]);

    const after = Option.getOrThrow(carryOut(start, planOf([1])));

    assert.strictEqual(after.points, 1 - 1 + 4);
    assert.strictEqual(playAll(after, [turn(1)]).points, 1 - 1 + 4 + 2);
  });

  it("says nothing of the points until the last card has moved", () => {
    const start = tableOf(
      [
        "RedArrows",
        ["Spring", "tilted"],
        ["Star", "tilted"],
        ["Yoyo", "tilted"],
        "Bell",
        "Lantern",
      ],
      { points: 5 }
    );

    const first = stepOf(playAll(start, [turn(0)]), straighten(1));

    assert.deepStrictEqual(first.happenings, [
      Happened.Spent({ card: id(0), points: 1 }),
      Happened.Straightened({ card: id(1) }),
      Happened.Rebounded({ card: id(3) }),
    ]);
    assert.strictEqual(first.round.points, 5 - 1);

    const second = stepOf(first.round, straighten(2));

    assert.deepStrictEqual(second.happenings, [
      Happened.Spent({ card: id(0), points: 2 }),
      Happened.Straightened({ card: id(2) }),
      Happened.Scored({ card: id(1), points: 4 }),
      Happened.Reacted({ card: id(4), kind: "Bell", points: 3, times: 3 }),
      Happened.Reacted({ card: id(5), kind: "Lantern", points: 1, times: 1 }),
    ]);
    assert.strictEqual(second.round.points, 5 - 3 + 4 + 3 + 1);
    assert.isTrue(Option.isNone(second.round.maybeActivation));
  });

  it("scores the same when it stops before straightening all it could", () => {
    const start = tableOf(
      ["RedArrows", ["Spring", "tilted"], ["Star", "tilted"], "Lantern"],
      { points: 5 }
    );

    const midway = playAll(start, [turn(0), straighten(1)]);

    assert.strictEqual(midway.points, 5 - 1);
    assert.strictEqual(playAll(midway, [stop]).points, 5 - 1 + 4 + 1);
    assert.strictEqual(Round.stopChoosing(midway).points, 5 - 1 + 4 + 1);
    assert.strictEqual(playAll(start, [turn(0), stop]).points, 5 + 1);
  });

  it("counts Lantern as the activation leaves it", () => {
    const risen = tableOf(["Arch", ["Lantern", "tilted"]]);
    const fallen = tableOf(["Lantern", "Wind"]);

    assert.strictEqual(playAll(risen, [turn(0), aim(1)]).points, 1);
    assert.strictEqual(playAll(fallen, [turn(1), aim(0)]).points, 6);
  });
});

describe("Cherry doubles the whole activation", () => {
  const cards = [
    "RedArrows",
    ["Spring", "tilted"],
    ["Top", "tilted"],
    "Eye",
  ] as const;

  it("with all that both cards score, and is spent", () => {
    const start = tableOf(cards, { multiplier: 2, points: 10 });

    for (const targets of [
      [1, 2],
      [2, 1],
    ]) {
      const after = Option.getOrThrow(carryOut(start, planOf(targets)));

      assert.strictEqual(after.points, 10 - 3 + 2 * (4 + 6));
      assert.strictEqual(after.multiplier, 1);
    }
  });

  it("but not what the passive cards score, which does not spend it", () => {
    const start = tableOf(
      ["RedArrows", ["Star", "tilted"], ["Eye", "tilted"], "Bell"],
      { multiplier: 2, points: 3 }
    );

    const after = Option.getOrThrow(carryOut(start, planOf([1, 2])));

    assert.strictEqual(after.points, 3 - 3 + 2);
    assert.strictEqual(after.multiplier, 2);
  });
});

/** What is worth something for how it stands or for what others go through. */
const sensitive: readonly Placed[] = [
  ["Bell", "tilted"],
  ["Igloo", "tilted"],
  ["Lantern", "tilted"],
  ["Spring", "tilted"],
  ["Star", "tilted"],
  ["Top", "tilted"],
  ["Yoyo", "tilted"],
];

const companies: readonly (readonly Placed[])[] = [
  [],
  ["Yoyo", ["Yoyo", "tilted"]],
  [["Yoyo", "tilted"], ["Yoyo", "tilted"], "Bell"],
  ["Bell", "Lantern", ["Igloo", "tilted"], ["Yoyo", "tilted"]],
];

describe("the order cards are chosen in makes no difference", () => {
  it.each(["RedArrows", "GreenArrows"] as const)(
    "for the two that %s straightens, nor for those that pay",
    (source) => {
      let compared = 0;

      for (const [one, other] of Array.cartesian(sensitive, sensitive)) {
        for (const company of companies) {
          for (const price of [1, 2]) {
            const round = tableOf([source, one, other, ...company], {
              multiplier: 2,
              points: 20,
              price,
            });

            const chosen = planOf([1, 2]);
            const size = Activation.cardsToPay(round, chosen);

            for (const payWith of choose(
              Activation.payers(round, chosen),
              size
            )) {
              const plan = { ...chosen, payWith };

              const reversed = {
                ...chosen,
                payWith: Array.reverse(payWith),
                targets: Array.reverse(chosen.targets),
              };

              const maybeAfter = carryOut(round, plan);

              assert.deepStrictEqual(carryOut(round, reversed), maybeAfter);
              compared += Option.isSome(maybeAfter) ? 1 : 0;
            }
          }
        }
      }

      assert.isAbove(compared, 300);
    },
    60_000
  );
});
