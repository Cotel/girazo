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

const draw = (card: number) => cases.DrawCard.make({ card: id(card) });

const rise = (card: number) => cases.StraightenItself.make({ card: id(card) });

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

const last = { turn: Round.TURNS };

/** The rules of the games dealt while Spider locked. */
const withLocks = { edition: "WithLocks" } as const;

describe("Wave and Cloud pay the shared price with points", () => {
  it("Wave straightens by paying, scores 1 and raises the price each time", () => {
    const round = playAll(tableOf(["Wave"], { points: 5 }), [
      turn(0),
      rise(0),
      turn(0),
      rise(0),
    ]);

    assert.strictEqual(round.points, 5 + 2 - 1 + 1 + 2 - 2 + 1);
    assert.strictEqual(round.price, 3);
  });

  it("Wave does not straighten when frozen, upright or without points", () => {
    const frozen = playAll(tableOf(["Wave", "Spider"]), [
      turn(0),
      turn(1),
      aim(0),
    ]);

    assert.strictEqual(refusal(frozen, rise(0)), "CannotStraighten");
    assert.strictEqual(
      refusal(tableOf(["Wave"], { points: 9 }), rise(0)),
      "CannotStraighten"
    );
    assert.strictEqual(
      refusal(playAll(tableOf(["Wave"], { price: 3 }), [turn(0)]), rise(0)),
      "CannotStraighten"
    );
  });

  it("Cloud puts upright cards down without tilting, until the deck runs out", () => {
    const start = tableOf(["Cloud"], { drawPile: ["Star", "Eye"], points: 9 });
    const round = playAll(start, [draw(0), draw(0)]);

    assert.deepStrictEqual(kindsOf(round), ["Cloud", "Star", "Eye"]);
    assert.isTrue(Array.every(round.table, ({ upright }) => upright));
    assert.strictEqual(round.points, 9 - 1 - 2);
    assert.strictEqual(refusal(round, draw(0)), "CannotDraw");
  });

  it("Cloud tilts for 1 point, and still pays to draw before or after", () => {
    const start = tableOf(["Cloud"], { drawPile: ["Star", "Eye"], points: 5 });
    const tilted = playAll(start, [turn(0)]);

    assert.strictEqual(tilted.points, 6);
    assert.strictEqual(tilted.price, 1);
    assert.strictEqual(tilted.table.length, 1);

    for (const moves of [
      [turn(0), draw(0), draw(0)],
      [draw(0), turn(0), draw(0)],
      [draw(0), draw(0), turn(0)],
    ]) {
      const round = playAll(start, moves);

      assert.strictEqual(round.points, 5 + 1 - 1 - 2);
      assert.deepStrictEqual(
        Array.map(round.table, ({ upright }) => upright),
        [false, true, true]
      );
    }

    assert.strictEqual(refusal(tilted, turn(0)), "CannotTurn");
  });

  it("Cloud can pay for its first card with the point it scores", () => {
    const start = tableOf(["Cloud"], { drawPile: ["Star"] });

    assert.strictEqual(refusal(start, draw(0)), "CannotDraw");
    assert.strictEqual(playAll(start, [turn(0), draw(0)]).points, 0);
  });

  it("the point of Cloud takes the double of Cherry; paying to draw does not", () => {
    const start = tableOf(["Cherry", "Cloud"], {
      drawPile: ["Star"],
      points: 1,
    });

    const drawn = playAll(start, [turn(0), draw(1)]);

    assert.strictEqual(drawn.multiplier, 2);
    assert.strictEqual(playAll(drawn, [turn(1)]).points, 1 - 1 + 2);
  });

  it("a frozen Cloud does not tilt but still pays to draw", () => {
    const start = tableOf(["Cloud"], { drawPile: ["Star"], points: 1 });

    const frozen = {
      ...start,
      table: Array.map(start.table, (card) =>
        Card.freeze(card, { through: 2 })
      ),
    };

    assert.strictEqual(refusal(frozen, turn(0)), "CannotTurn");
    assert.strictEqual(playAll(frozen, [draw(0)]).table.length, 2);
  });

  it("Cloud did not tilt in games from before", () => {
    const start = tableOf(["Cloud"], { edition: "BeforeBubble" });

    assert.strictEqual(refusal(start, turn(0)), "CannotTurn");
  });

  it("Cloud also works tilted, but not with a full table", () => {
    const paid = playAll(
      tableOf(["Rain", "Star"], { drawPile: ["Cloud", "Star", "Eye"] }),
      [turn(1), turn(0), draw(2)]
    );

    assert.strictEqual(paid.table.length, 5);

    const full = tableOf(["Cloud", ...Array.replicate("Star" as const, 8)], {
      drawPile: ["Eye"],
      points: 9,
    });

    assert.strictEqual(refusal(full, draw(0)), "CannotDraw");
  });
});

describe("Cherry", () => {
  it("scores nothing, and doubles only the next card that scores", () => {
    const start = tableOf(["Cherry", "Star", "Star"]);

    assert.strictEqual(playAll(start, [turn(0)]).points, 0);
    assert.strictEqual(
      playAll(start, [turn(0), turn(1), turn(2)]).points,
      6 + 3
    );
  });

  it("doubles again for another Cherry, up to ×4", () => {
    const start = tableOf([...Array.replicate("Cherry" as const, 7), "Star"]);

    const waiting = Array.map([1, 2, 3, 7], (amount) =>
      playAll(start, Array.map(Array.range(0, amount - 1), turn))
    );

    assert.deepStrictEqual(
      Array.map(waiting, ({ multiplier }) => multiplier),
      [2, 4, 4, 4]
    );
    assert.deepStrictEqual(
      Array.map(waiting, (round) => playAll(round, [turn(7)]).points),
      [6, 12, 12, 12]
    );
  });

  it("piles up on itself when straightened", () => {
    const round = playAll(tableOf(["Cherry", "Arch", "Star"]), [
      turn(0),
      turn(1),
      aim(0),
      turn(0),
      turn(2),
    ]);

    assert.strictEqual(round.points, 12);
    assert.strictEqual(round.multiplier, 1);
  });

  it("scores 2 at the end of each turn if it is tilted, never multiplied", () => {
    const start = tableOf(["Cherry", "Cherry", "Cherry"]);
    const second = playAll(start, [turn(0), turn(1), end]);

    assert.strictEqual(second.points, 2 + 2);
    assert.strictEqual(
      playAll(second, [cases.StraightenFree.make({ target: id(0) }), end])
        .points,
      4 + 2
    );
  });

  it("scored 2 when tilted and did not pile up in games from before", () => {
    const start = tableOf(["Cherry", "Cherry", "Star", "Star"], {
      edition: "BeforeBubble",
    });

    assert.strictEqual(playAll(start, [turn(0), turn(2)]).points, 2 + 6);
    assert.strictEqual(
      playAll(start, [turn(0), turn(1), turn(2), turn(3), end]).points,
      2 + 4 + 6 + 3
    );
  });

  it("is not spent on what does not score, and does not double payments", () => {
    const round = playAll(tableOf(["Cherry", "RedArrows", "Star"]), [
      turn(2),
      turn(0),
      turn(1),
      straighten(2),
      cases.StopStraightening.make({}),
      turn(2),
    ]);

    assert.strictEqual(round.points, 3 - 1 + 6);
  });

  it("expires when the turn ends and does not double upright Eyes", () => {
    const next = playAll(tableOf(["Cherry", "Eye", "Star"]), [turn(0), end]);

    assert.strictEqual(next.points, 2 + 3);
    assert.strictEqual(next.multiplier, 1);
  });
});

describe("in a game with locks, Lightning freezes and Spider locks", () => {
  it("Lightning stays frozen until the next turn ends", () => {
    const second = playAll(tableOf(["Lightning", "Star"], withLocks), [
      turn(0),
      turn(1),
      end,
    ]);

    assert.strictEqual(second.points, 7 + 3);
    assert.strictEqual(refusal(second, free(0)), "CannotStraighten");
    assert.isNull(refusal(playAll(second, [free(1), end]), free(0)));
  });

  it("what Spider locks does not come back all round", () => {
    const fourth = playAll(tableOf(["Star", "Spider"], withLocks), [
      turn(0),
      turn(1),
      aim(0),
      end,
      free(1),
      end,
      end,
    ]);

    assert.strictEqual(fourth.turn, 4);
    assert.isTrue(
      Option.exists(Round.findCard(fourth, id(0)), ({ isLocked }) => isLocked)
    );
    assert.strictEqual(playAll(fourth, [end]).points, 3 + 6);
  });

  it("holding cards on the last turn costs no points either", () => {
    const round = playAll(
      tableOf(["Star", "Spider", "Lightning"], { ...last, ...withLocks }),
      [turn(0), turn(1), aim(0), turn(2), end]
    );

    assert.strictEqual(round.points, 3 + 6 + 7);
  });

  it("Spider takes any other card, tilted or upright", () => {
    const round = playAll(tableOf(["Star", "Eye", "Spider"], withLocks), [
      turn(0),
      turn(2),
    ]);

    assert.isNull(refusal(round, aim(0)));
    assert.isNull(refusal(round, aim(1)));
    assert.strictEqual(refusal(round, aim(2)), "CannotAim");
  });

  it("an upright locked card can be tilted, and then stays that way", () => {
    const locked = playAll(tableOf(["Star", "Spider", "Arch"], withLocks), [
      turn(1),
      aim(0),
      turn(0),
    ]);

    assert.strictEqual(locked.points, 6 + 3);
    assert.deepStrictEqual(Round.targets(playAll(locked, [turn(2)])), [id(1)]);
    assert.strictEqual(
      refusal(playAll(locked, [end]), free(0)),
      "CannotStraighten"
    );
  });

  it("Wind can tilt an upright locked card", () => {
    const round = playAll(tableOf(["Star", "Spider", "Wind"], withLocks), [
      turn(1),
      aim(0),
      turn(2),
      aim(0),
    ]);

    assert.isTrue(Array.every(round.table, ({ upright }) => !upright));
  });

  it("a lock leaves the ice, and the card obeys both", () => {
    const frozen = playAll(
      tableOf(["Eye", "GreenArrows", "Spider"], withLocks),
      [turn(0), turn(1), straighten(0, [0]), turn(2)]
    );

    const locked = playAll(frozen, [aim(0)]);

    const [eye] = locked.table;

    assert.deepStrictEqual(
      [eye?.isLocked, eye?.maybeFreeze],
      [true, Option.some({ through: 2 })]
    );
    assert.strictEqual(refusal(locked, turn(0)), "CannotTurn");

    // The ice melts first: then only the lock is left.
    const third = playAll(locked, [end, free(1), end, free(2)]);
    const tilted = playAll(third, [turn(0)]);

    assert.strictEqual(tilted.points, third.points + 2);
    assert.strictEqual(
      refusal(playAll(tilted, [turn(2), aim(0), end]), free(0)),
      "CannotStraighten"
    );
  });

  it("Lightning tilts while locked and freezes as well", () => {
    const round = playAll(tableOf(["Lightning", "Spider"], withLocks), [
      turn(1),
      aim(0),
      turn(0),
    ]);

    const [lightning] = round.table;

    assert.strictEqual(round.points, 6 + 7);
    assert.deepStrictEqual(
      [lightning?.isLocked, lightning?.maybeFreeze],
      [true, Option.some({ through: 2 })]
    );
  });

  it("Spider takes a frozen or locked card and keeps it down all round", () => {
    const third = playAll(tableOf(["Lightning", "Spider"], withLocks), [
      turn(0),
      turn(1),
      aim(0),
      end,
      free(1),
      turn(1),
      aim(0),
      end,
    ]);

    assert.strictEqual(third.points, 7 + 6 + 6);
    assert.deepStrictEqual(Round.targets(third), [id(1)]);
  });

  it("Spider takes a frozen clone", () => {
    const round = playAll(
      tableOf(["Lightning", "Butterfly", "Spider"], withLocks),
      [turn(1), aim(0), turn(3), turn(2)]
    );

    assert.isTrue(Array.contains(Round.targets(round), id(3)));

    const { 3: clone } = playAll(round, [aim(3)]).table;

    assert.deepStrictEqual([clone?.isEphemeral, clone?.isLocked], [true, true]);
  });

  it("Spider scores with no other card on the table, and Cherry doubles it", () => {
    const alone = playAll(tableOf(["Spider"], withLocks), [turn(0)]);

    assert.strictEqual(alone.points, 6);
    assert.isTrue(Round.PhaseSchema.guards.Playing(alone.phase));

    const doubled = playAll(
      tableOf(["Spider"], { multiplier: 2, ...withLocks }),
      [turn(0)]
    );

    assert.strictEqual(doubled.points, 12);
  });

  it("Spider does not score until the card to lock is chosen", () => {
    const round = playAll(tableOf(["Star", "Spider"], withLocks), [
      turn(0),
      turn(1),
    ]);

    assert.strictEqual(round.points, 3);
    assert.strictEqual(playAll(round, [aim(0)]).points, 3 + 6);
  });
});

describe("Butterfly", () => {
  it("puts down an upright clone that leaves when the turn ends", () => {
    const cloned = playAll(tableOf(["Star", "Butterfly"]), [
      turn(0),
      turn(1),
      aim(0),
    ]);

    assert.deepStrictEqual(kindsOf(cloned), ["Star", "Butterfly", "Star"]);

    const next = playAll(cloned, [turn(2), end]);

    assert.strictEqual(next.points, 3 + 3);
    assert.deepStrictEqual(kindsOf(next), ["Star", "Butterfly"]);
  });

  it("does not clone Butterflies, nor with a full table", () => {
    const two = playAll(tableOf(["Butterfly", "Butterfly", "Star"]), [turn(0)]);

    assert.strictEqual(refusal(two, aim(1)), "CannotAim");

    const full = playAll(
      tableOf(["Butterfly", ...Array.replicate("Star" as const, 8)]),
      [turn(0)]
    );

    assert.isTrue(Round.PhaseSchema.guards.Playing(full.phase));
  });

  it("an upright clone of Eye gives 3, and one of Lightning its own points", () => {
    const eye = playAll(tableOf(["Eye", "Butterfly"]), [
      turn(0),
      turn(1),
      aim(0),
      end,
    ]);

    assert.strictEqual(eye.points, 2 + 3);

    const lightning = playAll(tableOf(["Lightning", "Butterfly"], last), [
      turn(1),
      aim(0),
      turn(2),
      end,
    ]);

    assert.strictEqual(lightning.points, 3 + 1);
  });

  it("the next card to arrive does not inherit the identity of the clone", () => {
    const next = playAll(
      tableOf(["Star", "Butterfly"], { drawPile: ["Moon"] }),
      [turn(1), aim(0), end]
    );

    assert.deepStrictEqual(
      Array.map(next.table, ({ id: own }) => own),
      [id(0), id(1), id(3)]
    );
  });
});

const pouredOn = (stars: number, drawPile: readonly Card.Kind[]) =>
  playAll(
    tableOf(["Rain", ...Array.replicate("Star" as const, stars)], {
      drawPile,
    }),
    [turn(0)]
  );

const eatenAt = (price: number, payWith: readonly number[]) =>
  refusal(
    playAll(tableOf(["Star", "Eye", "Eye", "Eye", "Mouth"], { price }), [
      turn(0),
      turn(4),
    ]),
    straighten(0, payWith)
  );

describe("Rain and Mouth", () => {
  it("Rain puts down two tilted cards, and neither pays nor straightens", () => {
    const round = playAll(
      tableOf(["Star", "Rain"], {
        drawPile: ["Eye", "Moon", "Sun"],
        price: 2,
      }),
      [turn(0), turn(1)]
    );

    assert.strictEqual(round.points, 3 + 1);
    assert.strictEqual(round.price, 2);
    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
    assert.deepStrictEqual(
      Array.map(round.table, ({ isEphemeral, kind, upright }) => [
        kind,
        upright,
        isEphemeral,
      ]),
      [
        ["Star", false, false],
        ["Rain", false, false],
        ["Eye", false, false],
        ["Moon", false, false],
      ]
    );
  });

  it("Rain puts down what fits and what is left, and always scores", () => {
    const nearlyFull = pouredOn(7, ["Eye", "Eye"]);
    const lastOne = pouredOn(1, ["Eye"]);
    const dry = pouredOn(1, []);

    assert.deepStrictEqual(
      Array.map([nearlyFull, lastOne, dry], ({ points, table }) => [
        table.length,
        points,
      ]),
      [
        [9, 1],
        [3, 1],
        [2, 1],
      ]
    );
  });

  it("Mouth removes others, even frozen ones, but not the one it straightens", () => {
    const chosen = playAll(tableOf(["Star", "Lightning", "Mouth"]), [
      turn(0),
      turn(1),
      turn(2),
    ]);

    assert.strictEqual(refusal(chosen, straighten(0, [0])), "WrongPayment");

    const eaten = playAll(chosen, [straighten(0, [1])]);

    assert.strictEqual(eaten.points, 3 + (3 + 1) + 4);
    assert.deepStrictEqual(kindsOf(eaten), ["Star", "Mouth"]);
    assert.deepStrictEqual(eaten.drawPile, []);
  });

  it("Mouth can be one of the cards it removes", () => {
    const table = tableOf(["Star", "Eye", "Mouth"], { price: 3 });

    const round = playAll(table, [turn(0), turn(2), straighten(0, [1, 2])]);

    assert.strictEqual(round.points, 3 + 4);
    assert.strictEqual(round.price, 4);
    assert.deepStrictEqual(kindsOf(round), ["Star"]);
    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });

  it("Mouth removes one card at prices 1 and 2, and one less than the price from there", () => {
    assert.isNull(eatenAt(1, [1]));
    assert.isNull(eatenAt(2, [1]));
    assert.strictEqual(eatenAt(2, [1, 2]), "WrongPayment");
    assert.isNull(eatenAt(4, [1, 2, 3]));
  });

  it("keep their old rules in the moves saved with them", () => {
    const before = {
      drawPile: ["Eye", "Moon", "Sun"],
      edition: "BeforeBubble",
      price: 2,
    } as const;

    const rained = playAll(tableOf(["Star", "Rain"], before), [
      turn(0),
      turn(1),
      straighten(0),
    ]);

    assert.strictEqual(rained.points, 3 + 1);
    assert.strictEqual(rained.price, 3);
    assert.deepStrictEqual(kindsOf(rained), ["Star", "Rain", "Eye", "Moon"]);
    assert.strictEqual(
      refusal(
        playAll(tableOf(["Star", "Eye", "Mouth"], before), [turn(0), turn(2)]),
        straighten(0, [1])
      ),
      "WrongPayment"
    );
  });
});

describe("cards that count the table or the deck", () => {
  it("Moon scores without ice, Sun counts the table and Mountain counts other upright cards", () => {
    const start = tableOf(["Moon", "Sun", "Mountain"], {
      drawPile: ["Star", "Star", "Star"],
    });

    assert.strictEqual(playAll(start, [turn(0)]).points, 2);
    assert.strictEqual(playAll(start, [turn(1)]).points, 3);
    assert.strictEqual(playAll(start, [turn(2)]).points, 5);
    assert.strictEqual(playAll(start, [turn(0), turn(2)]).points, 2 + 3);
  });

  it("Moon releases locked and frozen cards without changing poses", () => {
    const start = tableOf(
      ["Star", "Spider", "Lightning", "GreenArrows", "Eye", "Cherry", "Moon"],
      withLocks
    );

    const frozen = playAll(start, [
      turn(0),
      turn(1),
      aim(0),
      turn(2),
      turn(4),
      turn(3),
      straighten(4, [4]),
      cases.StopStraightening.make({}),
      turn(5),
    ]);

    const thawed = playAll(frozen, [turn(6)]);

    assert.strictEqual(thawed.points - frozen.points, 2 * (2 + 3 * 2));
    assert.deepStrictEqual(Round.heldCards(thawed), []);
    assert.deepStrictEqual(
      Array.map(thawed.table, ({ upright }) => upright),
      [false, false, false, false, true, false, false]
    );
    assert.strictEqual(playAll(thawed, [turn(4)]).points, thawed.points + 2);
  });

  it("Moon leaves a clone a clone", () => {
    const round = playAll(tableOf(["Star", "Butterfly", "Spider", "Moon"]), [
      turn(1),
      aim(0),
      turn(2),
      aim(4),
      turn(3),
    ]);

    const { 4: clone } = round.table;

    assert.deepStrictEqual(
      [clone?.isEphemeral, clone?.isLocked],
      [true, false]
    );
    assert.strictEqual(playAll(round, [end]).table.length, 4);
  });

  it("Cherry doubles Flower's full bonus only when no card remains upright", () => {
    const start = tableOf(["Cherry", "Flower"]);

    assert.strictEqual(playAll(start, [turn(0), turn(1)]).points, 2 * (2 + 2));
  });

  it("Snail gives twice the price, 8 at most", () => {
    const points = Array.map(
      [1, 3, 4, 7],
      (price) => playAll(tableOf(["Spiral"], { price }), [turn(0)]).points
    );

    assert.deepStrictEqual(points, [2, 6, 8, 8]);
  });
});

describe("the full table", () => {
  it("with 9 cards none arrives and the deck is left alone", () => {
    const next = playAll(
      tableOf(Array.replicate("Star" as const, 9), { drawPile: ["Eye"] }),
      [turn(0), end]
    );

    assert.strictEqual(next.table.length, Round.CAPACITY);
    assert.deepStrictEqual(next.drawPile, ["Eye"]);
    assert.deepStrictEqual(
      next.phase,
      Round.PhaseSchema.cases.ChoosingFree.make({ maybeArrived: Option.none() })
    );
  });
});

const held = (...others: readonly Card.Kind[]) =>
  playAll(tableOf(["Star", "GreenArrows", ...others]), [
    turn(0),
    turn(1),
    straighten(0, [0]),
  ]);

describe("a card Sprout straightens and freezes at once", () => {
  it("stands up but does not tilt until the next turn ends", () => {
    const second = playAll(held(), [end, free(1)]);

    assert.strictEqual(refusal(held(), turn(0)), "CannotTurn");
    assert.strictEqual(refusal(second, turn(0)), "CannotTurn");
    assert.isNull(refusal(playAll(second, [end]), turn(0)));
  });

  it("can be picked by Spider", () => {
    const spider = playAll(held("Spider"), [turn(2)]);

    assert.deepStrictEqual(Round.targets(spider), [id(0), id(1)]);
  });

  it("counts as upright for Mountain and for Eye", () => {
    const round = playAll(tableOf(["Eye", "GreenArrows", "Mountain"]), [
      turn(0),
      turn(1),
      straighten(0, [0]),
      turn(2),
      end,
    ]);

    assert.strictEqual(round.points, 2 + 3 + 3);
  });

  it("can be cloned, and the clone arrives free", () => {
    const round = playAll(held("Butterfly"), [turn(2), aim(0), turn(3)]);

    assert.strictEqual(round.points, 3 + 3);
  });

  it("can be removed by Mouth", () => {
    const round = playAll(held("Mouth", "Eye"), [turn(2), straighten(1, [0])]);

    assert.deepStrictEqual(kindsOf(round), ["GreenArrows", "Mouth", "Eye"]);
  });
});

/** The Star waits tilted to be straightened by Sprout, last on the table. */
const paying = (...others: readonly Card.Kind[]) =>
  tableOf(["Star", ...others, "GreenArrows"]);

describe("what Sprout can freeze", () => {
  it("takes an upright card, which cannot tilt until the next turn ends", () => {
    const round = playAll(paying("Eye"), [
      turn(0),
      turn(2),
      straighten(0, [1]),
    ]);

    const second = playAll(round, [end, free(2)]);

    assert.strictEqual(refusal(round, turn(1)), "CannotTurn");
    assert.strictEqual(refusal(second, turn(1)), "CannotTurn");
    assert.isNull(refusal(playAll(second, [end]), turn(1)));
  });

  it("takes a frozen card and keeps it frozen a whole turn more", () => {
    const second = playAll({ ...paying("Lightning"), ...withLocks }, [
      turn(1),
      end,
      turn(0),
      turn(2),
      straighten(0, [1]),
    ]);

    const third = playAll(second, [end]);

    assert.strictEqual(refusal(third, free(1)), "CannotStraighten");
    assert.isNull(refusal(playAll(third, [free(2), end]), free(1)));
  });

  it("takes each card once per activation, and never the frozen one to straighten", () => {
    const start = playAll(paying("Eye", "Sun"), [
      turn(0),
      turn(1),
      turn(3),
      straighten(0, [2]),
    ]);

    assert.strictEqual(refusal(start, straighten(1, [2, 0])), "WrongPayment");
    assert.isNull(refusal(start, straighten(1, [3, 0])));

    const frozen = playAll({ ...paying("Lightning"), ...withLocks }, [
      turn(0),
      turn(1),
      turn(2),
    ]);

    assert.deepStrictEqual(Round.targets(frozen), [id(0)]);
  });

  it("takes a locked card too, which stays locked", () => {
    const round = playAll({ ...paying("Eye", "Spider"), ...withLocks }, [
      turn(0),
      turn(2),
      aim(1),
      turn(3),
    ]);

    assert.deepStrictEqual(Round.payers(round, id(0)), [
      id(0),
      id(1),
      id(2),
      id(3),
    ]);

    const [, paid] = playAll(round, [straighten(0, [1])]).table;

    assert.deepStrictEqual(
      [paid?.isLocked, paid?.maybeFreeze],
      [true, Option.some({ through: 2 })]
    );
  });
});

describe("Wind", () => {
  it("must tilt another upright card without activating it", () => {
    const choosing = playAll(tableOf(["Wind", "Lightning", "Cloud"]), [
      turn(0),
    ]);

    assert.deepStrictEqual(Round.targets(choosing), [id(1), id(2)]);
    assert.strictEqual(
      refusal(choosing, cases.StopStraightening.make({})),
      "WrongPhase"
    );
    assert.strictEqual(refusal(choosing, aim(0)), "CannotAim");
    assert.strictEqual(choosing.points, 0);

    const tilted = Result.getOrThrow(Round.play(choosing, aim(1)));

    assert.deepStrictEqual(tilted.happenings, [
      Round.Happened.Turned({ card: id(1) }),
      Round.Happened.Scored({ card: id(0), points: 6 }),
    ]);
    assert.deepStrictEqual(
      Array.map(tilted.round.table, ({ upright }) => upright),
      [false, false, true]
    );
    assert.deepStrictEqual(Round.targets(playAll(tilted.round, [end])), [
      id(0),
      id(1),
    ]);
  });

  it("scores even when the only other upright card is frozen", () => {
    const round = playAll(held("Wind"), [turn(2)]);

    assert.strictEqual(round.phase._tag, "Playing");
    assert.strictEqual(round.points, 3 + 6);
  });

  it("keeps scoring while held and tilted, through the last turn", () => {
    const round = playAll(tableOf(["Wind", "Spider", "Star"], withLocks), [
      turn(0),
      aim(2),
      turn(1),
      aim(0),
      end,
      free(2),
      end,
      free(1),
      end,
      end,
    ]);

    assert.strictEqual(round.points, 6 + 6 + 4);
  });

  it("scores for a tilted clone before it leaves and doubles only the activation", () => {
    const round = playAll(tableOf(["Butterfly", "Wind", "Cherry"]), [
      turn(0),
      aim(1),
      turn(2),
      turn(3),
      aim(1),
      end,
    ]);

    assert.strictEqual(round.points, 12 + 1 + 1 + 2);
    assert.deepStrictEqual(kindsOf(round), ["Butterfly", "Wind", "Cherry"]);
  });

  it("does not score at the end if straightened", () => {
    const round = playAll(tableOf(["Wind", "Arch", "Star"], last), [
      turn(0),
      aim(2),
      turn(1),
      aim(0),
      end,
    ]);

    assert.strictEqual(round.points, 6);
  });
});

const springIn = (edition: Round.Edition) =>
  playAll(tableOf(["Spring", "Arch", "Cherry", "RedArrows"], { edition }), [
    turn(0),
    turn(2),
    turn(1),
    aim(0),
    turn(0),
    turn(3),
    straighten(0),
    cases.StopStraightening.make({}),
  ]).points;

describe("Spring", () => {
  it("scores when straightened for free but not on arrival or cloning", () => {
    const next = playAll(
      Round.deal(["Spring", "Butterfly", "Star", "Spring"]),
      [turn(0), turn(1), aim(0), end]
    );

    assert.strictEqual(next.points, 2);

    const restored = Result.getOrThrow(Round.play(next, free(0)));

    assert.deepStrictEqual(restored.happenings, [
      Round.Happened.Straightened({ card: id(0) }),
      Round.Happened.Scored({ card: id(0), points: 4 }),
    ]);
    assert.strictEqual(restored.round.points, 6);
  });

  it("scores on every return, and the first one after Cherry is double", () => {
    assert.strictEqual(springIn("Current"), 2 + 2 * 4 + 2 - 1 + 4);
    assert.strictEqual(springIn("BeforeReturns"), 2 + 4 + 2 * 2 - 1 + 4);
  });

  it("scores double with each of the two Flame straightens", () => {
    const round = playAll(
      tableOf(["RedArrows", "Spring", "Spring", "Cherry"]),
      [turn(1), turn(2), turn(3), turn(0), straighten(1), straighten(2)]
    );

    assert.strictEqual(round.points, 2 + 2 - 1 - 2 + 2 * (4 + 4));
    assert.strictEqual(round.multiplier, 1);
  });

  it("scores when Sprout freezes it as it stands", () => {
    const round = playAll(tableOf(["Spring", "GreenArrows"]), [
      turn(0),
      turn(1),
      straighten(0, [0]),
    ]);

    assert.strictEqual(round.points, 6);
    assert.strictEqual(refusal(round, turn(0)), "CannotTurn");
  });

  it("scores double together with the card that straightens it", () => {
    const cards = ["Spring", "Cherry", "Mouth"] as const;
    const moves = [turn(0), turn(1), turn(2), straighten(0, [1])];

    const pointsIn = (edition: Round.Edition) =>
      playAll(tableOf(cards, { edition }), moves).points;

    assert.strictEqual(pointsIn("Current"), 2 + 2 * 4 + 2 * 4);
    assert.strictEqual(pointsIn("BeforeReturns"), 2 + 4 + 2 * 4);
  });
});
