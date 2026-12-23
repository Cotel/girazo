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
    assert.strictEqual(refusal(start, turn(0)), "CannotTurn");
  });

  it("Cloud also works tilted, but not with a full table", () => {
    const paid = playAll(
      tableOf(["Rain", "Star"], { drawPile: ["Cloud", "Eye"] }),
      [turn(1), turn(0), straighten(1), draw(2)]
    );

    assert.strictEqual(paid.table.length, 4);

    const full = tableOf(["Cloud", ...Array.replicate("Star" as const, 8)], {
      drawPile: ["Eye"],
      points: 9,
    });

    assert.strictEqual(refusal(full, draw(0)), "CannotDraw");
  });
});

describe("Cherry", () => {
  it("doubles the next card that scores, and two Cherries do not make x4", () => {
    const start = tableOf(["Cherry", "Cherry", "Star", "Star"]);

    assert.strictEqual(playAll(start, [turn(0), turn(2)]).points, 2 + 6);
    assert.strictEqual(
      playAll(start, [turn(0), turn(1), turn(2), turn(3)]).points,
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

    assert.strictEqual(round.points, 3 + 2 - 1 + 6);
  });

  it("expires when the turn ends and does not double upright Eyes", () => {
    const next = playAll(tableOf(["Cherry", "Eye", "Star"]), [turn(0), end]);

    assert.strictEqual(next.points, 2 + 3);
    assert.isFalse(next.isDoubling);
  });
});

describe("Lightning and Spider freeze", () => {
  it("Lightning stays frozen until the next turn ends", () => {
    const second = playAll(tableOf(["Lightning", "Star"]), [
      turn(0),
      turn(1),
      end,
    ]);

    assert.strictEqual(second.points, 7 + 3);
    assert.strictEqual(refusal(second, free(0)), "CannotStraighten");
    assert.isNull(refusal(playAll(second, [free(1), end]), free(0)));
  });

  it("what Spider freezes does not come back all round", () => {
    const fourth = playAll(tableOf(["Star", "Spider"]), [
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
      Option.exists(Round.findCard(fourth, id(0)), (card) =>
        Card.isFrozen(card, 4)
      )
    );
    assert.strictEqual(playAll(fourth, [end]).points, 3 + 6);
  });

  it("freezing on the last turn costs no points either", () => {
    const round = playAll(tableOf(["Star", "Spider", "Lightning"], last), [
      turn(0),
      turn(1),
      aim(0),
      turn(2),
      end,
    ]);

    assert.strictEqual(round.points, 3 + 6 + 7);
  });

  it("Spider only takes another card that is tilted", () => {
    const round = playAll(tableOf(["Star", "Eye", "Spider"]), [
      turn(0),
      turn(2),
    ]);

    assert.strictEqual(refusal(round, aim(1)), "CannotAim");
    assert.strictEqual(refusal(round, aim(2)), "CannotAim");
    assert.isNull(refusal(round, aim(0)));
  });

  it("Spider takes a frozen card and keeps it frozen all round", () => {
    const third = playAll(tableOf(["Lightning", "Spider"]), [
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
    const round = playAll(tableOf(["Lightning", "Butterfly", "Spider"]), [
      turn(1),
      aim(0),
      turn(3),
      turn(2),
    ]);

    assert.deepStrictEqual(Round.targets(round), [id(1), id(3)]);
  });

  it("Spider scores with no other card tilted, and Cherry doubles it", () => {
    const alone = playAll(tableOf(["Spider", "Star"]), [turn(0)]);

    assert.strictEqual(alone.points, 6);
    assert.isTrue(Round.PhaseSchema.guards.Playing(alone.phase));

    const doubled = playAll(tableOf(["Spider"], { isDoubling: true }), [
      turn(0),
    ]);

    assert.strictEqual(doubled.points, 12);
  });

  it("Spider does not score until the card to freeze is chosen", () => {
    const round = playAll(tableOf(["Star", "Spider"]), [turn(0), turn(1)]);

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

  it("an upright clone of Eye gives 3, and one of Lightning its 7", () => {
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

    assert.strictEqual(lightning.points, 7);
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

describe("Rain and Mouth", () => {
  it("Rain puts down tilted as many cards from the deck as the price", () => {
    const round = playAll(
      tableOf(["Star", "Rain"], {
        drawPile: ["Eye", "Moon", "Sun"],
        price: 2,
      }),
      [turn(0), turn(1), straighten(0)]
    );

    assert.strictEqual(round.points, 3 + 1);
    assert.strictEqual(round.price, 3);
    assert.deepStrictEqual(
      Array.map(round.table, ({ kind, upright }) => [kind, upright]),
      [
        ["Star", true],
        ["Rain", false],
        ["Eye", false],
        ["Moon", false],
      ]
    );
  });

  it("Rain offers no choice without cards or room left", () => {
    const dry = playAll(tableOf(["Star", "Rain"]), [turn(0), turn(1)]);

    assert.isTrue(Round.PhaseSchema.guards.Playing(dry.phase));

    const full = playAll(
      tableOf(["Rain", ...Array.replicate("Star" as const, 8)], {
        drawPile: ["Eye"],
      }),
      [turn(1), turn(0)]
    );

    assert.isTrue(Round.PhaseSchema.guards.Playing(full.phase));
  });

  it("Mouth removes others, even frozen ones, but not the one it straightens", () => {
    const chosen = playAll(tableOf(["Star", "Lightning", "Mouth"]), [
      turn(0),
      turn(1),
      turn(2),
    ]);

    assert.strictEqual(refusal(chosen, straighten(0, [0])), "WrongPayment");

    const eaten = playAll(chosen, [straighten(0, [1])]);

    assert.strictEqual(eaten.points, 3 + 7 + 4);
    assert.deepStrictEqual(kindsOf(eaten), ["Star", "Mouth"]);
    assert.deepStrictEqual(eaten.drawPile, []);
  });

  it("Mouth can be one of the cards it removes", () => {
    const table = tableOf(["Star", "Eye", "Mouth"], { price: 2 });

    const round = playAll(table, [turn(0), turn(2), straighten(0, [1, 2])]);

    assert.strictEqual(round.points, 3 + 4);
    assert.strictEqual(round.price, 3);
    assert.deepStrictEqual(kindsOf(round), ["Star"]);
    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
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

  it("Moon clears Spider, Lightning and Sprout ice without changing poses", () => {
    const start = tableOf([
      "Star",
      "Spider",
      "Lightning",
      "GreenArrows",
      "Eye",
      "Cherry",
      "Moon",
    ]);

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
    assert.deepStrictEqual(Round.frozenCards(thawed), []);
    assert.deepStrictEqual(
      Array.map(thawed.table, ({ upright }) => upright),
      [false, false, false, false, true, false, false]
    );
    assert.strictEqual(playAll(thawed, [turn(4)]).points, thawed.points + 2);
  });

  it("Cherry doubles Flower's full bonus only when no card remains upright", () => {
    const start = tableOf(["Cherry", "Flower"]);

    assert.strictEqual(
      playAll(start, [turn(0), turn(1)]).points,
      2 + 2 * (2 + 2)
    );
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
  it("stands up but does not tilt until the next turn", () => {
    const round = held();

    assert.strictEqual(refusal(round, turn(0)), "CannotTurn");
    assert.strictEqual(playAll(round, [end, free(1), turn(0)]).points, 3 + 3);
  });

  it("cannot be picked by Spider", () => {
    const spider = playAll(held("Spider"), [turn(2)]);

    assert.deepStrictEqual(Round.targets(spider), [id(1)]);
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
    const round = playAll(held("Mouth", "Eye"), [
      turn(2),
      straighten(1, [0, 3]),
    ]);

    assert.deepStrictEqual(kindsOf(round), ["GreenArrows", "Mouth"]);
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

  it("keeps scoring while frozen and tilted, through the last turn", () => {
    const round = playAll(tableOf(["Wind", "Spider", "Star"]), [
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

    assert.strictEqual(round.points, 2 + 12 + 1 + 1);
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

  it("scores on every return without consuming Cherry", () => {
    const round = playAll(tableOf(["Spring", "Arch", "Cherry", "RedArrows"]), [
      turn(0),
      turn(2),
      turn(1),
      aim(0),
      turn(0),
      turn(3),
      straighten(0),
    ]);

    assert.strictEqual(round.points, 2 + 2 + 4 + 4 - 1 + 4);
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

  it("leaves Cherry to double Rain even when straightened by it", () => {
    const round = playAll(
      tableOf(["Spring", "Cherry", "Rain"], { drawPile: ["Spring"] }),
      [turn(0), turn(1), turn(2), straighten(0)]
    );

    assert.strictEqual(round.points, 2 + 2 + 4 + 2);
  });
});
