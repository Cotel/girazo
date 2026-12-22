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

describe("Ola y Nube pagan el precio común con puntos", () => {
  it("Ola se endereza pagando, suma 1 y sube el precio cada vez", () => {
    const round = playAll(tableOf(["Wave"], { points: 5 }), [
      turn(0),
      rise(0),
      turn(0),
      rise(0),
    ]);

    assert.strictEqual(round.points, 5 + 2 - 1 + 1 + 2 - 2 + 1);
    assert.strictEqual(round.price, 3);
  });

  it("Ola no se endereza bloqueada, ni de pie, ni sin puntos", () => {
    const locked = playAll(tableOf(["Wave", "Spider"]), [
      turn(0),
      turn(1),
      aim(0),
    ]);

    assert.strictEqual(refusal(locked, rise(0)), "CannotStraighten");
    assert.strictEqual(
      refusal(tableOf(["Wave"], { points: 9 }), rise(0)),
      "CannotStraighten"
    );
    assert.strictEqual(
      refusal(playAll(tableOf(["Wave"], { price: 3 }), [turn(0)]), rise(0)),
      "CannotStraighten"
    );
  });

  it("Nube pone cartas de pie sin girarse, hasta quedarse sin mazo", () => {
    const start = tableOf(["Cloud"], { drawPile: ["Star", "Eye"], points: 9 });
    const round = playAll(start, [draw(0), draw(0)]);

    assert.deepStrictEqual(kindsOf(round), ["Cloud", "Star", "Eye"]);
    assert.isTrue(Array.every(round.table, ({ upright }) => upright));
    assert.strictEqual(round.points, 9 - 1 - 2);
    assert.strictEqual(refusal(round, draw(0)), "CannotDraw");
    assert.strictEqual(refusal(start, turn(0)), "CannotTurn");
  });

  it("Nube también vale girada, pero no con la mesa llena", () => {
    const paid = playAll(
      tableOf(["Arch", "Cloud", "Star"], { drawPile: ["Eye"], points: 9 }),
      [turn(2), turn(0), straighten(2, [1]), draw(1)]
    );

    assert.strictEqual(paid.table.length, 4);

    const full = tableOf(["Cloud", ...Array.replicate("Star" as const, 8)], {
      drawPile: ["Eye"],
      points: 9,
    });

    assert.strictEqual(refusal(full, draw(0)), "CannotDraw");
  });
});

describe("Cereza", () => {
  it("dobla la siguiente que sume, y dos Cerezas no hacen x4", () => {
    const start = tableOf(["Cherry", "Cherry", "Star", "Star"]);

    assert.strictEqual(playAll(start, [turn(0), turn(2)]).points, 2 + 6);
    assert.strictEqual(
      playAll(start, [turn(0), turn(1), turn(2), turn(3)]).points,
      2 + 4 + 6 + 3
    );
  });

  it("no se gasta con lo que no suma, ni dobla lo que se paga", () => {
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

  it("caduca al acabar el turno y no dobla los ojos de pie", () => {
    const next = playAll(tableOf(["Cherry", "Eye", "Star"]), [turn(0), end]);

    assert.strictEqual(next.points, 2 + 3);
    assert.isFalse(next.isDoubling);
  });
});

describe("Rayo y Araña bloquean", () => {
  it("Rayo se bloquea hasta que acaba el turno siguiente", () => {
    const second = playAll(tableOf(["Lightning", "Star"]), [
      turn(0),
      turn(1),
      end,
    ]);

    assert.strictEqual(second.points, 7 + 3);
    assert.strictEqual(refusal(second, free(0)), "CannotStraighten");
    assert.isNull(refusal(playAll(second, [free(1), end]), free(0)));
  });

  it("lo que bloquea Araña no vuelve en toda la ronda", () => {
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
        Card.isBlocked(card, 4)
      )
    );
    assert.strictEqual(playAll(fourth, [end]).points, 3 + 7);
  });

  it("en el último turno las dos restan 2 al final", () => {
    const round = playAll(tableOf(["Star", "Spider", "Lightning"], last), [
      turn(0),
      turn(1),
      aim(0),
      turn(2),
      end,
    ]);

    assert.strictEqual(round.points, 3 + 7 + 7 - 4);
  });

  it("Araña solo toma otra girada y sin bloquear", () => {
    const round = playAll(tableOf(["Star", "Eye", "Spider"]), [
      turn(0),
      turn(2),
    ]);

    assert.strictEqual(refusal(round, aim(1)), "CannotAim");
    assert.strictEqual(refusal(round, aim(2)), "CannotAim");
    assert.isNull(refusal(round, aim(0)));
  });
});

describe("Mariposa", () => {
  it("pone de pie un clon que se va al acabar el turno", () => {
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

  it("no clona Mariposas ni con la mesa llena", () => {
    const two = playAll(tableOf(["Butterfly", "Butterfly", "Star"]), [turn(0)]);

    assert.strictEqual(refusal(two, aim(1)), "CannotAim");

    const full = playAll(
      tableOf(["Butterfly", ...Array.replicate("Star" as const, 8)]),
      [turn(0)]
    );

    assert.isTrue(Round.PhaseSchema.guards.Playing(full.phase));
  });

  it("un clon de Ojo de pie da 3 y uno bloqueado no resta", () => {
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

  it("la carta que llega después no hereda la identidad del clon", () => {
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

describe("Lluvia y Boca", () => {
  it("Lluvia pone giradas tantas del mazo como el precio", () => {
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

  it("Lluvia no abre elección si no quedan cartas o sitio", () => {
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

  it("Boca quita otras, aunque estén bloqueadas, y nunca a sí misma", () => {
    const chosen = playAll(tableOf(["Star", "Lightning", "Mouth"]), [
      turn(0),
      turn(1),
      turn(2),
    ]);

    assert.strictEqual(refusal(chosen, straighten(0, [2])), "WrongPayment");
    assert.strictEqual(refusal(chosen, straighten(0, [0])), "WrongPayment");

    const eaten = playAll(chosen, [straighten(0, [1])]);

    assert.strictEqual(eaten.points, 3 + 7 + 4);
    assert.deepStrictEqual(kindsOf(eaten), ["Star", "Mouth"]);
    assert.deepStrictEqual(eaten.drawPile, []);
  });
});

describe("las que cuentan la mesa o el mazo", () => {
  it("Luna cuenta huecos, Sol el mazo y Montaña las de pie", () => {
    const start = tableOf(["Moon", "Sun", "Mountain"], {
      drawPile: ["Star", "Star", "Star"],
    });

    assert.strictEqual(playAll(start, [turn(0)]).points, 6);
    assert.strictEqual(playAll(start, [turn(1)]).points, 5);
    assert.strictEqual(playAll(start, [turn(2)]).points, 4);
    assert.strictEqual(playAll(start, [turn(0), turn(2)]).points, 6 + 2);
  });

  it("Espiral da el doble del precio, 8 como mucho", () => {
    const points = Array.map(
      [1, 3, 4, 7],
      (price) => playAll(tableOf(["Spiral"], { price }), [turn(0)]).points
    );

    assert.deepStrictEqual(points, [2, 6, 8, 8]);
  });
});

describe("la mesa llena", () => {
  it("con 9 cartas no llega ninguna y el mazo no se toca", () => {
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
