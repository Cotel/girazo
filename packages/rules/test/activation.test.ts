import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Order, pipe, Random, Result } from "effect";

import * as Activation from "../src/activation.ts";
import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import { choose, movesFrom } from "./best-score.ts";

const after = (round: Round.Round, move: Move.Move) =>
  Result.getOrThrow(Round.play(round, move)).round;

const isStraighten = Move.MoveSchema.guards.Straighten;

/** Whether a card that pays without being the target is, or is not, a Yoyo. */
const paysWith = (round: Round.Round, move: Move.Move, isYoyo: boolean) =>
  isStraighten(move) &&
  Array.some(
    round.table,
    ({ id, kind }) =>
      id !== move.target &&
      Array.contains(move.payWith, id) &&
      (kind === "Yoyo") === isYoyo
  );

/**
 * Every table reachable by playing the moves one at a time. A plan does not
 * say which target each card pays for, and that only matters to a Yoyo: it
 * pays last, so the orders that freeze it lying down for nothing are left out.
 */
const endings = (
  round: Round.Round,
  hasYoyoPaid = false
): readonly Round.Round[] =>
  Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"])(round.phase)
    ? pipe(
        movesFrom(round),
        Array.filter((move) => !(hasYoyoPaid && paysWith(round, move, false))),
        Array.flatMap((move) =>
          endings(after(round, move), paysWith(round, move, true))
        )
      )
    : [round];

/** Every table reachable by choosing everything before paying. */
const plannedEndings = (round: Round.Round, card: Card.Card) => {
  const affordable = Array.filter(
    Activation.choices(round, card),
    ({ maybeObstacle }) => Option.isNone(maybeObstacle)
  );

  const plans = Array.flatMap(affordable, ({ amount }) => {
    const plan = Activation.start(card.id, amount);

    return Array.flatMap(
      choose(Activation.targets(round, card.id), amount),
      (targets) =>
        Array.map(
          choose(
            Activation.payers(round, { source: card.id, targets }),
            Activation.cardsToPay(round, plan)
          ),
          (payWith) => ({ ...plan, payWith, targets })
        )
    );
  });

  const all = [Activation.start(card.id, 0), ...plans];

  return Array.map(
    Array.filter(all, (plan) => Activation.isComplete(round, plan)),
    (plan) =>
      Array.reduce(
        Option.getOrThrow(Activation.moves(round, plan)),
        round,
        after
      )
  );
};

/** Each table with its best score: with Top, the order of two targets counts. */
const keysOf = (rounds: readonly Round.Round[]) => {
  const best = new Map<string, number>();

  for (const { points, ...table } of rounds) {
    const key = JSON.stringify(table);

    best.set(key, Math.max(points, best.get(key) ?? points));
  }

  return Array.sort(
    Array.map([...best], ([key, points]) => `${key}${points}`),
    Order.String
  );
};

/** The tables of one round played at random. */
const wander = Effect.fn("wander")(function* wanderRound() {
  const seen: Round.Round[] = [];

  const kinds = yield* Random.shuffle([
    ...Card.starterDeck,
    ...Card.RewardSchema.literals,
  ]);

  const order = Array.take(kinds, 10);

  let round = Round.deal(order);

  while (!Round.PhaseSchema.guards.Finished(round.phase)) {
    seen.push(round);

    const moves = movesFrom(round);
    const pick = yield* Random.nextIntBetween(0, moves.length);
    const move = moves[pick] ?? moves[0];

    if (move === undefined) {
      break;
    }

    round = after(round, move);
  }

  return Array.filter(seen, ({ phase }) =>
    Round.PhaseSchema.guards.Playing(phase)
  );
});

describe("activating with everything paid up front", () => {
  it.effect(
    "reaches the same tables as the moves one at a time",
    () =>
      Effect.gen(function* sameEndings() {
        const walks = yield* Effect.replicateEffect(wander(), 150);
        const rounds = Array.flatten(walks);

        let compared = 0;

        for (const round of rounds) {
          const sources = Array.filter(
            round.table,
            (card) =>
              Round.canBeTurned(round, card) && Card.hasTargets(card.kind)
          );

          for (const card of sources) {
            const turned = after(
              round,
              Move.MoveSchema.cases.Turn.make({ card: card.id })
            );

            assert.deepStrictEqual(
              keysOf(plannedEndings(round, card)),
              keysOf(endings(turned))
            );
            compared += 1;
          }
        }

        assert.isAbove(compared, 300);
      }).pipe(Random.withSeed(1)),
    180_000
  );
});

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

const firstChoices = (round: Round.Round) =>
  Array.flatMap(Array.take(round.table, 1), (card) =>
    Activation.choices(round, card)
  );

const reasons = (round: Round.Round) =>
  Array.getSomes(
    Array.map(firstChoices(round), ({ maybeObstacle }) => maybeObstacle)
  );

const obstacles = (round: Round.Round) =>
  Array.map(firstChoices(round), ({ maybeObstacle, total }) => [
    total,
    Option.getOrNull(Option.map(maybeObstacle, ({ _tag }) => _tag)),
  ]);

describe("the choices of a card", () => {
  it("Flame charges the total and says when points or cards are short", () => {
    const cards = [
      ["RedArrows", "Upright"],
      ["Star", "Turned"],
      ["Star", "Turned"],
    ] as const;

    assert.deepStrictEqual(obstacles(tableOf(cards, { points: 4, price: 2 })), [
      [2, null],
      [5, "FewPoints"],
    ]);
    assert.deepStrictEqual(
      obstacles(tableOf(Array.take(cards, 2), { points: 9 })),
      [
        [1, null],
        [3, "FewTargets"],
      ]
    );
  });

  it("Sprout counts towards its own payment, and two never fit at price 5", () => {
    const cards = [
      ["GreenArrows", "Upright"],
      ["Star", "Turned"],
      ["Star", "Turned"],
      ["Eye", "Turned"],
    ] as const;

    assert.deepStrictEqual(obstacles(tableOf(cards)), [
      [1, null],
      [3, null],
    ]);
    assert.deepStrictEqual(obstacles(tableOf(cards, { price: 5 })), [
      [5, "FewToFreeze"],
      [11, "NeverFits"],
    ]);
  });

  it("Sprout says how many cards are missing for its second effect", () => {
    const round = tableOf([
      ["GreenArrows", "Upright"],
      ["Eye", "Turned"],
      ["Flower", "Turned"],
      ["Star", "Upright"],
    ]);

    assert.deepStrictEqual(reasons({ ...round, price: 2 }), [
      Activation.Obstructed.FewToFreeze({ missing: 1, total: 5 }),
    ]);
  });

  it("Sprout can freeze the two it straightens, whatever the order", () => {
    const round = tableOf([
      ["GreenArrows", "Upright"],
      ["Star", "Turned"],
      ["Eye", "Turned"],
    ]);

    const ids = Array.map(round.table, ({ id }) => id);
    const [source = Card.IdSchema.make(0), ...targets] = ids;

    for (const chosen of [targets, Array.reverse(targets)]) {
      const plan = { amount: 2, payWith: ids, source, targets: chosen };

      const played = Array.reduce(
        Option.getOrThrow(Activation.moves(round, plan)),
        round,
        after
      );

      assert.deepStrictEqual(
        Array.map(played.table, (card) => [
          card.upright,
          Card.isFrozen(card, 1),
          Card.isFrozen(card, 2),
        ]),
        [
          [false, true, true],
          [true, true, true],
          [true, true, true],
        ]
      );
    }
  });

  it("Mouth cannot remove the card it straightens", () => {
    const cards = [
      ["Mouth", "Upright"],
      ["Star", "Turned"],
      ["Eye", "Upright"],
    ] as const;

    assert.deepStrictEqual(reasons(tableOf(cards, { price: 3 })), []);
    assert.deepStrictEqual(reasons(tableOf(cards, { price: 4 })), [
      Activation.Obstructed.FewRemovable({ amount: 1, missing: 1, total: 3 }),
    ]);
  });

  it("Bow costs nothing, but needs a tilted card that is not a Bow", () => {
    const bow = ["Arch", "Upright"] as const;
    const spent = [bow, ["Star", "Turned"]] as const;
    const bows = [bow, ["Arch", "Turned"]] as const;

    assert.deepStrictEqual(obstacles(tableOf(spent, { price: 9 })), [
      [0, null],
    ]);
    assert.deepStrictEqual(obstacles(tableOf(bows)), [[0, "FewTargets"]]);
  });

  it("picks for you when there is nothing to choose", () => {
    const round = tableOf([
      ["GreenArrows", "Upright"],
      ["Star", "Turned"],
      ["Eye", "Turned"],
    ]);

    const ids = Array.map(round.table, ({ id }) => id);
    const [source = Card.IdSchema.make(0), ...targets] = ids;

    assert.deepStrictEqual(
      Activation.fill(round, Activation.start(source, 2)),
      { amount: 2, payWith: ids, source, targets }
    );
  });
});

const reason = (round: Round.Round) =>
  Option.getOrNull(
    Option.flatMap(
      Array.head(round.table),
      (card) => Activation.terms(round, card).maybeObstacle
    )
  );

describe("what stops the cards that choose nothing", () => {
  it("Bubble needs a card in the deck, but no room", () => {
    const full = tableOf([
      ["Bubble", "Upright"],
      ...Array.replicate(["Star", "Turned"] as const, 8),
    ]);

    assert.deepStrictEqual(
      reason(full),
      Activation.Obstructed.FewInPile({ found: 0, needed: 1 })
    );
    assert.isNull(reason({ ...full, drawPile: ["Star"] }));
  });

  it("Spark needs room, but no card in the deck", () => {
    const cards = Array.replicate(["Star", "Turned"] as const, 8);
    const spark = ["Spark", "Upright"] as const;

    assert.isNull(reason(tableOf([spark])));
    assert.deepStrictEqual(
      reason(tableOf([spark, ...cards])),
      Activation.Obstructed.FewSpaces({ found: 0, needed: 1 })
    );
  });
});

describe("Top plans", () => {
  const round = tableOf([
    ["RedArrows", "Upright"],
    ["Star", "Turned"],
    ["Top", "Turned"],
    ["Eye", "Upright"],
    ["Heron", "Upright"],
  ]);

  const straightened = (points: number, edition: Round.Edition) => {
    const start = { ...round, edition, points };

    const plan = {
      ...Activation.start(Card.IdSchema.make(0), 2),
      targets: Array.map([2, 1], (id) => Card.IdSchema.make(id)),
    };

    return Array.reduce(
      Option.getOrThrow(Activation.moves(start, plan)),
      start,
      after
    ).points;
  };

  it("counts both cards for Top, whichever is chosen first", () => {
    assert.strictEqual(straightened(9, "Current"), 9 - 3 + 6);
    assert.strictEqual(straightened(9, "BeforeReturns"), 9 - 3 + 6);
  });

  it("straightens Top first in an older game, if its points pay for the other card", () => {
    const short = { ...round, points: 1 };

    assert.strictEqual(straightened(1, "BeforeReturns"), 1 - 1 + 4 - 2);
    assert.deepStrictEqual(obstacles({ ...short, edition: "BeforeReturns" }), [
      [1, null],
      [3, null],
    ]);
    assert.deepStrictEqual(obstacles(short), [
      [1, null],
      [3, "FewPoints"],
    ]);
  });
});

describe("Wind and Spring plans", () => {
  it("only lets Wind skip its target when there is none", () => {
    const wind = Card.IdSchema.make(0);
    const plan = Activation.start(wind, 0);
    const alone = Round.deal(["Wind"]);
    const pair = Round.deal(["Wind", "Star"]);

    assert.deepStrictEqual(firstChoices(alone), []);
    assert.isTrue(Option.isSome(Activation.moves(alone, plan)));
    assert.isFalse(Activation.isComplete(pair, plan));
    assert.isTrue(Option.isNone(Activation.moves(pair, plan)));
    assert.deepStrictEqual(
      Activation.fill(pair, Activation.start(wind, 1)).targets,
      [Card.IdSchema.make(1)]
    );
  });

  it("uses Spring first in an older game, when Flame needs its points for the second target", () => {
    const round = tableOf(
      [
        ["RedArrows", "Upright"],
        ["Star", "Turned"],
        ["Spring", "Turned"],
        ["Eye", "Turned"],
      ],
      { edition: "BeforeReturns", points: 2, price: 2 }
    );

    const source = Card.IdSchema.make(0);
    const star = Card.IdSchema.make(1);
    const spring = Card.IdSchema.make(2);
    const eye = Card.IdSchema.make(3);
    const plan = Activation.start(source, 2);

    assert.deepStrictEqual(obstacles(round), [
      [2, null],
      [5, null],
    ]);
    assert.deepStrictEqual(Activation.fill(round, plan).targets, [spring]);
    assert.deepStrictEqual(Activation.requiredFirsts(round, plan), [spring]);
    assert.deepStrictEqual(
      Activation.requiredFirsts(round, { ...plan, targets: [spring] }),
      []
    );
    assert.deepStrictEqual(
      Activation.targetOptions(round, { ...plan, targets: [star] }),
      [spring]
    );
    assert.isFalse(
      Activation.isComplete(round, { ...plan, targets: [star, eye] })
    );

    const moves = Option.getOrThrow(
      Activation.moves(round, { ...plan, targets: [star, spring] })
    );

    const result = Array.reduce(moves, round, after);

    assert.strictEqual(result.points, 2 - 2 + 4 - 3);
    assert.strictEqual(result.price, 4);
    assert.deepStrictEqual(obstacles({ ...round, points: 1 }), [
      [2, "FewPoints"],
      [5, "FewPoints"],
    ]);
    assert.deepStrictEqual(obstacles({ ...round, price: 4, points: 4 }), [
      [4, null],
      [9, "FewPoints"],
    ]);
  });
});

describe("asking again for the choices", () => {
  it("gives the ones already worked out for the same table", () => {
    const round = Round.deal(["RedArrows", "Star", "Spring"]);

    const [flame] = round.table;

    assert.isDefined(flame);

    if (flame !== undefined) {
      const known = Activation.choices(round, flame);

      assert.strictEqual(Activation.choices(round, flame), known);
      assert.notStrictEqual(
        Activation.choices({ ...round, points: 9 }, flame),
        known
      );
    }
  });
});
