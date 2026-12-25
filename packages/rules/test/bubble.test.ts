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

const stop = cases.StopStraightening.make({});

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

const tableOf = (
  kinds: readonly Card.Kind[],
  changes: Partial<Round.Round> = {}
): Round.Round => ({
  ...Round.deal([]),
  arrivals: kinds.length,
  table: Array.map(kinds, Card.arrive),
  ...changes,
});

const kindsOf = (round: Round.Round) =>
  Array.map(round.table, ({ kind }) => kind);

const ephemeralsOf = (round: Round.Round) =>
  Array.map(
    Array.filter(round.table, ({ isEphemeral }) => isEphemeral),
    ({ kind, upright }) => [kind, upright] as const
  );

const turned = (round: Round.Round, ...ids: readonly number[]) => ({
  ...round,
  table: Array.map(round.table, (card) =>
    Array.contains(ids, card.id) ? { ...card, upright: false } : card
  ),
});

const stars = (amount: number) => Array.replicate("Star" as const, amount);

const last = { turn: Round.TURNS };

describe("Bubble", () => {
  it("leaves the table and puts down two upright ephemeral cards", () => {
    const start = tableOf(["Eye", "Sun", "Bubble"], {
      drawPile: ["Star", "Lightning", "Moon"],
    });

    const { happenings, round } = Result.getOrThrow(Round.play(start, turn(2)));

    assert.deepStrictEqual(happenings, [
      Round.Happened.Turned({ card: id(2) }),
      Round.Happened.Removed({ card: id(2) }),
      Round.Happened.Arrived({ card: id(3) }),
      Round.Happened.Arrived({ card: id(4) }),
    ]);
    assert.deepStrictEqual(kindsOf(round), ["Eye", "Sun", "Star", "Lightning"]);
    assert.deepStrictEqual(ephemeralsOf(round), [
      ["Star", true],
      ["Lightning", true],
    ]);
    assert.deepStrictEqual(round.drawPile, ["Moon"]);
    assert.strictEqual(round.points, 0);
    assert.strictEqual(round.price, 1);
  });

  it("puts down only one with a full table or a single card left", () => {
    const full = tableOf(["Bubble", ...stars(8)], { drawPile: ["Eye", "Eye"] });
    const single = tableOf(["Bubble"], { drawPile: ["Eye"] });

    assert.strictEqual(playAll(full, [turn(0)]).table.length, 9);
    assert.deepStrictEqual(playAll(full, [turn(0)]).drawPile, ["Eye"]);
    assert.deepStrictEqual(kindsOf(playAll(single, [turn(0)])), ["Eye"]);
  });

  it("does nothing with an empty deck, tilted or under ice", () => {
    const ready = tableOf(["Bubble"], { drawPile: ["Eye"] });

    const held = (change: (card: Card.Card) => Card.Card) => ({
      ...ready,
      table: Array.map(ready.table, change),
    });

    assert.strictEqual(refusal(tableOf(["Bubble"]), turn(0)), "CannotTurn");
    assert.strictEqual(refusal(turned(ready, 0), turn(0)), "CannotTurn");
    assert.strictEqual(
      refusal(
        held((card) => Card.freeze(card, { through: 1 })),
        turn(0)
      ),
      "CannotTurn"
    );
    assert.isNull(refusal(held(Card.lock), turn(0)));
  });

  it("does not come back this round, and what it put down leaves with the turn", () => {
    const next = playAll(
      tableOf(["Eye", "Bubble"], { drawPile: ["Wind", "Eye", "Moon"] }),
      [turn(1), turn(2), aim(3), end]
    );

    // Both score before leaving: 6 and 1 for Wind, 3 for the upright Eye.
    assert.strictEqual(next.points, 6 + 1 + 3);
    assert.deepStrictEqual(kindsOf(next), ["Eye", "Moon"]);
    assert.deepStrictEqual(next.drawPile, []);
  });

  it("cloned by Butterfly does the same and leaves too", () => {
    const start = tableOf(["Bubble", "Butterfly"], {
      drawPile: ["Star", "Eye", "Sun", "Moon"],
    });

    const cloned = playAll(start, [turn(1), aim(0), turn(2)]);

    assert.deepStrictEqual(kindsOf(cloned), [
      "Bubble",
      "Butterfly",
      "Star",
      "Eye",
    ]);
    assert.deepStrictEqual(kindsOf(playAll(cloned, [turn(0), end])), [
      "Butterfly",
    ]);
  });

  it("puts down a Butterfly whose clones also leave", () => {
    const next = playAll(
      tableOf(["Star", "Bubble"], { drawPile: ["Butterfly"] }),
      [turn(1), turn(2), aim(0), end]
    );

    assert.deepStrictEqual(kindsOf(next), ["Star"]);
  });
});

describe("Spark", () => {
  it("scores 2 and puts down an ephemeral Star without using the deck", () => {
    const round = playAll(tableOf(["Spark"], { drawPile: ["Eye"] }), [turn(0)]);

    assert.strictEqual(round.points, 2);
    assert.deepStrictEqual(ephemeralsOf(round), [["Star", true]]);
    assert.deepStrictEqual(round.drawPile, ["Eye"]);
    assert.deepStrictEqual(kindsOf(playAll(round, [turn(1), end])), [
      "Spark",
      "Eye",
    ]);
  });

  it("does not score with an ephemeral card on the table, in any pose", () => {
    const twice = tableOf(["Spark", "Spark"]);

    assert.strictEqual(playAll(twice, [turn(0), turn(1)]).points, 2);
    assert.strictEqual(playAll(twice, [turn(0), turn(2), turn(1)]).points, 5);
  });

  it("does not score if it is itself ephemeral", () => {
    const cloned = playAll(tableOf(["Spark", "Butterfly"]), [
      turn(1),
      aim(0),
      turn(2),
    ]);

    assert.strictEqual(cloned.points, 0);
    assert.deepStrictEqual(ephemeralsOf(cloned), [
      ["Spark", false],
      ["Star", true],
    ]);
  });

  it("scores again once Mouth has removed the ephemeral cards", () => {
    const round = playAll(tableOf(["Spark", "Mouth", "Spark"]), [
      turn(0),
      turn(1),
      straighten(0, [3]),
      turn(2),
    ]);

    assert.strictEqual(round.points, 2 + 4 + 2);
  });

  it("needs room, and leaves Cherry waiting when it does not score", () => {
    const full = tableOf(["Spark", ...stars(8)]);

    const round = playAll(tableOf(["Spark", "Cherry", "Spark"]), [
      turn(0),
      turn(1),
      turn(2),
    ]);

    assert.strictEqual(refusal(full, turn(0)), "CannotTurn");
    assert.strictEqual(round.points, 2);
    assert.strictEqual(round.multiplier, 2);
  });
});

const topIn = (edition: Round.Edition) =>
  playAll(tableOf(["Top", "Yoyo", "Arch"], { edition }), [
    turn(0),
    turn(1),
    turn(2),
    aim(0),
  ]).points;

const freedWith = (edition: Round.Edition) =>
  Array.map([[], stars(1), stars(2), stars(3), stars(5)], (others) => {
    const table = tableOf(["Top", ...others], { edition });

    return playAll(turned(table, 0), [end, free(0)]).points;
  });

describe("Top", () => {
  it("scores 2 for each upright card and itself when straightened, up to 6", () => {
    assert.deepStrictEqual(freedWith("Current"), [2, 4, 6, 6, 6]);
  });

  it("does not count itself in the games dealt before it did", () => {
    assert.deepStrictEqual(freedWith("BeforeTopItself"), [0, 2, 4, 6, 6]);
  });

  it("scores as many times as Cherry says, and spends it", () => {
    for (const multiplier of [2, 4]) {
      const round = playAll(
        turned(tableOf(["Top", "Arch", "Star"], { multiplier }), 0),
        [turn(1), aim(0)]
      );

      assert.strictEqual(round.points, multiplier * (2 + 2));
      assert.strictEqual(round.multiplier, 1);
    }
  });

  it("counts the Yoyo that has just followed it", () => {
    assert.strictEqual(topIn("Current"), 2 + 2 + 2 * 2);
    assert.strictEqual(topIn("BeforeTopItself"), 2 + 2 + 2);
    assert.strictEqual(topIn("BeforeReturns"), 2 + 2);
  });

  it("counts frozen and ephemeral cards, but does not score by arriving", () => {
    const tilted = playAll(tableOf(["Top", "Butterfly", "GreenArrows"]), [
      turn(1),
      aim(0),
      turn(0),
      turn(2),
    ]);

    const frozenClone = playAll(tilted, [straighten(0, [3]), stop]);
    const frozenItself = playAll(tilted, [straighten(0, [0]), stop]);

    assert.strictEqual(tilted.points, 2);
    assert.strictEqual(frozenClone.points, 2 + 2 * 2);
    assert.strictEqual(frozenItself.points, 2 + 2 * 2);
  });
});

const weighedAt = (price: number) =>
  playAll(tableOf(["Scales"], { price }), [turn(0)]);

describe("Scales", () => {
  it("scores 7 only when the price is exactly 2", () => {
    assert.deepStrictEqual(
      Array.map([1, 2, 3], (price) => weighedAt(price).points),
      [3, 7, 3]
    );
    assert.strictEqual(weighedAt(2).price, 2);
  });
});

const endedAt = (price: number, moves: readonly Move.Move[]) =>
  playAll(tableOf(["Trident"], { ...last, price }), [...moves, end]).points;

describe("Trident", () => {
  it("scores 5 more if the turn ends with it tilted at price 3", () => {
    assert.strictEqual(endedAt(3, [turn(0)]), 3 + 5);
    assert.strictEqual(endedAt(2, [turn(0)]), 3);
    assert.strictEqual(endedAt(4, [turn(0)]), 3);
    assert.strictEqual(endedAt(3, []), 0);
  });

  it("counts the price as it ends, with Wave and Scales on the way", () => {
    const round = playAll(
      tableOf(["Trident", "Wave", "Scales"], { ...last, points: 0 }),
      [
        turn(0),
        turn(1),
        cases.StraightenItself.make({ card: id(1) }),
        turn(2),
        turn(1),
        cases.StraightenItself.make({ card: id(1) }),
        end,
      ]
    );

    assert.strictEqual(round.points, 3 + 2 - 1 + 1 + 7 + 2 - 2 + 1 + 5);
  });
});

const unlockedAt = (price: number) =>
  playAll(turned(tableOf(["Star", "Key"], { points: 9, price }), 0), [
    turn(1),
    straighten(0),
  ]);

describe("Key", () => {
  it("pays the price for one card, and scores 2, or 5 from price 3", () => {
    assert.deepStrictEqual(
      Array.map([1, 2, 3, 4], (price) => unlockedAt(price).points),
      [9 - 1 + 2, 9 - 2 + 2, 9 - 3 + 5, 9 - 4 + 5]
    );
    assert.strictEqual(unlockedAt(2).price, 3);
    assert.isTrue(Round.PhaseSchema.guards.Playing(unlockedAt(1).phase));
  });

  it("cannot pay with its own prize", () => {
    const poor = turned(tableOf(["Star", "Key"], { points: 2, price: 3 }), 0);
    const round = playAll(poor, [turn(1)]);

    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
    assert.strictEqual(round.points, 2);
  });
});

/** What Heron adds when a turn ends with those cards beside it. */
const heronWith = (
  others: readonly Card.Kind[],
  {
    changes = {},
    edition = "Current",
  }: { changes?: Partial<Card.Card>; edition?: Round.Edition } = {}
) => {
  const laid = tableOf(["Heron", ...others], { ...last, edition });

  return playAll(
    {
      ...laid,
      table: Array.map(laid.table, (card, index) =>
        index === 0 ? { ...card, ...changes } : card
      ),
    },
    [end]
  ).points;
};

describe("Heron", () => {
  it("scores 5 once for ending beside others, and 1 for each", () => {
    assert.strictEqual(heronWith([]), 0);
    assert.deepStrictEqual(
      Array.map([1, 2, 8], (count) => heronWith(stars(count))),
      [1 + 5, 2 + 5, 8 + 5]
    );
  });

  it("scores nothing for company that is tilted, or tilted itself", () => {
    const start = tableOf(["Heron", "Star"], last);

    assert.strictEqual(playAll(start, [turn(1), end]).points, 3);
    assert.strictEqual(playAll(start, [turn(0), end]).points, 4);
    assert.strictEqual(heronWith(stars(2), { changes: { upright: false } }), 0);
  });

  it("scores the same while it is frozen, and beside a frozen card", () => {
    const start = tableOf(["Heron", "Star", "Spider"], last);

    assert.strictEqual(playAll(start, [turn(2), aim(0), end]).points, 6 + 6);
    assert.strictEqual(playAll(start, [turn(2), aim(1), end]).points, 6 + 6);
  });

  it("keeps company with its clone, and both score", () => {
    const start = tableOf(["Heron", "Butterfly"], last);

    assert.strictEqual(playAll(start, [turn(1), aim(0), end]).points, 6 + 6);
  });

  it("counts ephemeral cards before they leave", () => {
    const start = tableOf(["Heron", "Bubble"], {
      ...last,
      drawPile: ["Star", "Heron"],
    });

    assert.strictEqual(playAll(start, [turn(1), end]).points, 7 + 7);
  });

  it("adds nothing for company in the games dealt before", () => {
    for (const edition of ["WithLocks", "BeforeReturns"] as const) {
      assert.strictEqual(heronWith([], { edition }), 0);
      assert.deepStrictEqual(
        Array.map([1, 8], (count) => heronWith(stars(count), { edition })),
        [1, 8]
      );
    }
  });
});

describe("Broom", () => {
  it("removes another tilted card, even frozen or locked, and scores 7", () => {
    const laid = tableOf(["Broom", "Star", "Star"]);

    const start = {
      ...laid,
      table: Array.map(laid.table, (card, index) =>
        index === 1 ? Card.freeze(Card.lock(card), { through: 2 }) : card
      ),
    };

    const chosen = playAll(turned(start, 1), [turn(0)]);

    assert.strictEqual(refusal(chosen, aim(2)), "CannotAim");
    assert.strictEqual(refusal(chosen, aim(0)), "CannotAim");

    const swept = playAll(chosen, [aim(1)]);

    assert.strictEqual(swept.points, 7);
    assert.strictEqual(swept.price, 1);
    assert.deepStrictEqual(kindsOf(swept), ["Broom", "Star"]);
  });

  it("may tilt without removing anything, and then scores nothing", () => {
    const start = turned(tableOf(["Broom", "Star"]), 1);

    const kept = playAll(start, [turn(0), cases.StopStraightening.make({})]);

    const alone = playAll(tableOf(["Broom", "Star"]), [turn(0)]);

    assert.strictEqual(kept.points, 0);
    assert.strictEqual(kept.table.length, 2);
    assert.strictEqual(alone.points, 0);
    assert.isTrue(Round.PhaseSchema.guards.Playing(alone.phase));
  });
});
