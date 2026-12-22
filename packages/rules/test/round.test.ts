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

describe("cada carta", () => {
  it("la Estrella da 3 y no se gira dos veces seguidas", () => {
    const round = playAll(["Star", "Star", "Eye"], [turn(0)]);

    assert.strictEqual(round.points, 3);
    assert.strictEqual(refusal(round, turn(0)), "CannotTurn");
  });

  it("el Ojo da 2 al girarlo, o 3 si acaba el turno de pie", () => {
    const order: Card.Kind[] = ["Eye", "Star", "Star"];

    assert.strictEqual(playAll(order, [turn(0), end]).points, 2);
    assert.strictEqual(playAll(order, [end]).points, 3);
  });

  it("un Ojo girado y vuelto a enderezar da los 2 y los 3", () => {
    const round = playAll(
      ["Eye", "RedArrows", "Star"],
      [turn(0), turn(1), straighten(0), end]
    );

    assert.strictEqual(round.points, 2 - 1 + 3);
  });

  it("la Flor cuenta las giradas, incluida ella y las bloqueadas", () => {
    const order: Card.Kind[] = ["Star", "Star", "Flower"];

    assert.strictEqual(playAll(order, [turn(2)]).points, 1);
    assert.strictEqual(playAll(order, [turn(0), turn(1), turn(2)]).points, 9);
  });

  it("las Flechas rojas enderezan hasta dos y pagan con puntos", () => {
    const round = playAll(
      ["Star", "Star", "RedArrows"],
      [turn(0), turn(1), turn(2), straighten(0), straighten(1)]
    );

    assert.strictEqual(round.points, 6 - 1 - 2);
    assert.deepStrictEqual(uprightOf(round), [true, true, false]);
    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });

  it("el Arco endereza una y gira otras sin su efecto", () => {
    const round = playAll(
      ["Star", "Eye", "Arch"],
      [turn(0), turn(2), straighten(0, [1])]
    );

    assert.strictEqual(round.points, 3);
    assert.deepStrictEqual(uprightOf(round), [true, false, false]);
    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });

  it("las Flechas verdes enderezan hasta dos y bloquean giradas", () => {
    const round = playAll(
      ["Star", "Eye", "GreenArrows"],
      [turn(0), turn(1), turn(2), straighten(0, [1])]
    );

    assert.strictEqual(round.points, 5);
    assert.deepStrictEqual(uprightOf(round), [true, false, false]);
    assert.deepStrictEqual(
      Array.map(round.table, (card) => Card.isBlocked(card, 1)),
      [false, true, false]
    );
  });
});

describe("lo que no se puede", () => {
  const afterRedArrows = playAll(
    ["Star", "Star", "RedArrows"],
    [turn(0), turn(2)]
  );

  it("una carta no se endereza a sí misma ni endereza una de pie", () => {
    assert.strictEqual(
      refusal(afterRedArrows, straighten(2)),
      "CannotStraighten"
    );
    assert.strictEqual(
      refusal(afterRedArrows, straighten(1)),
      "CannotStraighten"
    );
  });

  it("no se gira otra ni se acaba el turno a medio enderezar", () => {
    assert.strictEqual(refusal(afterRedArrows, turn(1)), "WrongPhase");
    assert.strictEqual(refusal(afterRedArrows, end), "WrongPhase");
  });

  it("sin puntos para pagar, las Flechas rojas no abren elección", () => {
    const round = playAll(["RedArrows", "Star", "Star"], [turn(0)]);

    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });

  it("se paga el precio justo, con cartas distintas y válidas", () => {
    const round = playAll(
      ["Star", "Star", "GreenArrows"],
      [turn(0), turn(2), straighten(0, [2]), turn(0), turn(1)]
    );

    const free2 = playAll(["Star", "Eye", "Arch", "Star"], [turn(0), turn(2)]);

    assert.strictEqual(round.points, 9);
    assert.strictEqual(refusal(free2, straighten(0, [])), "WrongPayment");
    assert.strictEqual(refusal(free2, straighten(0, [2])), "WrongPayment");
    assert.strictEqual(refusal(free2, straighten(0, [1, 1])), "WrongPayment");
  });
});

describe("el precio", () => {
  it("es común a la mesa, sube de uno en uno y vuelve a 1", () => {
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

  it("no obliga a enderezar la segunda", () => {
    const round = playAll(
      ["Star", "Star", "RedArrows"],
      [turn(0), turn(1), turn(2), straighten(0), stop, end]
    );

    assert.strictEqual(round.points, 5);
  });

  it("no cuenta la carta gratis", () => {
    const round = playAll(
      ["Star", "Star", "Eye", "Eye"],
      [turn(0), end, free(0)]
    );

    assert.strictEqual(round.price, 1);
    assert.deepStrictEqual(uprightOf(round), [true, true, true, true]);
  });
});

describe("la carta gratis", () => {
  it("es obligada si hay alguna girada que se pueda enderezar", () => {
    const round = playAll(["Star", "Star", "Eye", "Eye"], [turn(0), end]);

    assert.isTrue(Round.PhaseSchema.guards.ChoosingFree(round.phase));
    assert.strictEqual(refusal(round, turn(1)), "WrongPhase");
    assert.strictEqual(refusal(round, free(1)), "CannotStraighten");
  });

  it("se salta si no hay ninguna", () => {
    const round = playAll(["Star", "Star", "Eye", "Eye"], [end]);

    assert.isTrue(Round.PhaseSchema.guards.Playing(round.phase));
  });
});

describe("el bloqueo", () => {
  // Turno 1: el Ojo (1) queda bloqueado para enderezar la Estrella (0).
  const blocked = [turn(0), turn(1), turn(2), straighten(0, [1]), end];

  const order: Card.Kind[] = [
    "Star",
    "Eye",
    "GreenArrows",
    "RedArrows",
    "Star",
  ];

  it("dura hasta que acaba el turno siguiente, también para la gratis", () => {
    const second = playAll(order, blocked);

    assert.strictEqual(refusal(second, free(1)), "CannotStraighten");

    const paying = playAll(order, [...blocked, free(2), turn(0), turn(3)]);

    assert.strictEqual(refusal(paying, straighten(1)), "CannotStraighten");
    assert.isNull(refusal(paying, straighten(0)));
  });

  it("se levanta al empezar el turno de después", () => {
    const third = playAll(order, [...blocked, free(2), end]);

    assert.isNull(refusal(third, free(1)));
  });

  it("resta 2 por cada carta bloqueada en el último turno, no antes", () => {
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

    assert.strictEqual(lastTurn.points, 3 - 2);
    assert.strictEqual(thirdTurn.points, 3);
  });
});

describe("una ronda entera", () => {
  it("cuadra con la cuenta hecha a mano", () => {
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

    // 3 (Estrella) - 1 (precio) + 3 (Estrella) + 3 (Ojo de pie) = 8
    const first = [turn(0), turn(2), straighten(0), turn(0), end];

    // Gratis la Estrella. 8 + 3 + 2 (Ojo) + 4 (Flor, 4 giradas) = 17
    const second = [free(0), turn(0), turn(1), turn(3), end];

    // Gratis el Ojo. El Arco endereza la Flor girando el Ojo sin su efecto.
    // 17 + 5 (Flor, 5 giradas) = 22
    const third = [free(1), turn(4), straighten(3, [1]), turn(3), end];

    // Gratis la Flor. Las verdes enderezan la Estrella bloqueando 1 y el Ojo
    // bloqueando 2. 22 + 3 + 5 (Flor) + 3 (Ojo de pie) - 3 x 2 = 27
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
    assert.strictEqual(playAll(order, [...first, ...second]).points, 17);
    assert.strictEqual(playAll(order, afterThree).points, 22);

    const finished = playAll(order, [...afterThree, ...fourth]);

    assert.strictEqual(finished.points, 27);
    assert.isTrue(Round.PhaseSchema.guards.Finished(finished.phase));
    assert.isFalse(Round.hasWon(finished));
  });
});
