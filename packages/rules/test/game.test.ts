import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Result } from "effect";

import * as Card from "../src/card.ts";
import type * as Fate from "../src/fate.ts";
import * as Game from "../src/game.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import * as Run from "../src/run.ts";

const { cases } = Move.MoveSchema;

const endTurn = cases.EndTurn.make({});

const first = Card.IdSchema.make(0);

/** Una suerte sin barajar: cada mazo sale en su orden. */
const inOrder: Fate.Fate = {
  offers: Array.replicate(["Wave", "Sun", "Moon"] as const, Run.ROUNDS),
  shuffles: Array.replicate(
    Array.makeBy(20, (index) => index),
    Run.ROUNDS
  ),
};

const play = (run: Run.Run, move: Move.Move) =>
  Result.map(Run.play(inOrder, run, move), (step) => step.run);

/** La ronda en curso, a punto de acabar con esos puntos. */
const endingWith = (run: Run.Run, points: number): Run.Run => ({
  ...run,
  round: { ...run.round, points, table: [], turn: Round.TURNS },
});

const finishWith = (run: Run.Run, points: number) =>
  Result.getOrThrow(play(endingWith(run, points), endTurn));

const winRound = (run: Run.Run) => finishWith(run, Run.goalOf(run));

const add = cases.AddCard.make({ kind: "Sun" });

const start = Run.start(inOrder);

// La segunda ronda sale con las cartas nuevas delante.
const withRewards = (kinds: readonly Card.Reward[]): Fate.Fate => ({
  ...inOrder,
  offers: Array.replicate(kinds, Run.ROUNDS),
  shuffles: Array.map(inOrder.shuffles, (numbers) =>
    Array.map(numbers, (number) => (number >= 8 ? number - 100 : number))
  ),
});

// Gira todo menos los Ojos, que así suman 3 cada turno: da para los 22.
const winFirst = (fate: Fate.Fate) => {
  const moves: Move.Move[] = [];

  const step = (move: Move.Move) => {
    moves.push(move);

    return Result.getOrThrow(Game.replay(fate, moves));
  };

  let run = Run.start(fate);

  while (Run.StageSchema.guards.Playing(run.stage)) {
    const { phase } = run.round;
    const [target = first] = Round.targets(run.round);

    const star = Array.findFirst(
      run.round.table,
      ({ kind, upright }) => upright && kind !== "Eye"
    );

    if (Round.PhaseSchema.guards.ChoosingFree(phase)) {
      run = step(cases.StraightenFree.make({ target }));
    } else if (Round.PhaseSchema.guards.Straightening(phase)) {
      run = step(cases.StopStraightening.make({}));
    } else {
      run = step(
        Option.match(star, {
          onNone: () => endTurn,
          onSome: ({ id }) => cases.Turn.make({ card: id }),
        })
      );
    }
  }

  return moves;
};

const secondRound = (kind: Card.Reward) => {
  const fate = withRewards([kind]);

  return { fate, moves: [...winFirst(fate), cases.AddCard.make({ kind })] };
};

describe("las ocho rondas", () => {
  it("piden de 22 a 50 y llegar justo basta", () => {
    let run = start;

    const asked = [Run.goalOf(run)];

    while (!Run.StageSchema.guards.Won(run.stage)) {
      run = winRound(run);

      if (Run.StageSchema.guards.Choosing(run.stage)) {
        run = Result.getOrThrow(play(run, add));
        asked.push(Run.goalOf(run));
      }
    }

    assert.deepStrictEqual(asked, [22, 26, 30, 34, 38, 42, 46, 50]);
    assert.strictEqual(run.deck.length, 8 + 7);
    assert.isTrue(Result.isFailure(play(run, endTurn)));
  });

  it("quedarse a un punto acaba la partida", () => {
    const lost = finishWith(start, 21);

    assert.isTrue(Run.StageSchema.guards.Lost(lost.stage));
    assert.isTrue(Result.isFailure(play(lost, add)));
    assert.isTrue(Result.isFailure(play(lost, endTurn)));
  });

  it("cada ronda empieza de cero con todo el mazo", () => {
    const second = Result.getOrThrow(play(winRound(start), add));

    assert.strictEqual(second.number, 2);
    assert.strictEqual(second.round.points, 0);
    assert.strictEqual(second.round.turn, 1);
    assert.sameMembers(
      [
        ...Array.map(second.round.table, ({ kind }) => kind),
        ...second.round.drawPile,
      ],
      [...Card.starterDeck, "Sun"]
    );
  });
});

describe("entre rondas", () => {
  const choosing = winRound(start);

  it("se añade solo una de las ofrecidas, o se quita una copia", () => {
    assert.isTrue(
      Result.isFailure(play(choosing, cases.AddCard.make({ kind: "Rain" })))
    );

    const smaller = Result.getOrThrow(
      play(choosing, cases.RemoveCard.make({ kind: "Star" }))
    );

    assert.strictEqual(smaller.number, 2);
    assert.sameMembers(
      [...smaller.deck],
      ["Star", "Eye", "Eye", "Flower", "RedArrows", "Arch", "GreenArrows"]
    );
  });

  it("no se quita una que no está, ni con 6 en el mazo", () => {
    const smallest = { ...choosing, deck: Array.take(choosing.deck, 6) };

    const refused = Array.map(
      [
        play(choosing, cases.RemoveCard.make({ kind: "Moon" })),
        play(smallest, cases.RemoveCard.make({ kind: "Star" })),
      ],
      Result.isFailure
    );

    assert.deepStrictEqual(refused, [true, true]);
    assert.isTrue(Result.isSuccess(play(smallest, add)));
  });

  it("no se elige carta a mitad de ronda", () => {
    assert.isTrue(Result.isFailure(play(start, add)));
    assert.isTrue(
      Result.isFailure(play(start, cases.RemoveCard.make({ kind: "Star" })))
    );
  });
});

describe("la suerte", () => {
  it.effect("la misma semilla da siempre la misma partida", () =>
    Effect.gen(function* sameSeed() {
      const fate = yield* Run.castFate(7);
      const again = yield* Run.castFate(7);
      const other = yield* Run.castFate(8);

      assert.deepStrictEqual(fate, again);
      assert.notDeepEqual(fate, other);
    })
  );

  it.effect("ofrece tres distintas, y las doce salen parecido", () =>
    Effect.gen(function* fairOffers() {
      const fates = yield* Effect.forEach(Array.range(1, 400), Run.castFate);
      const offers = Array.flatMap(fates, (fate) => fate.offers);

      const isFair = Array.every(
        offers,
        (offer) => Array.dedupe(offer).length === 3
      );

      assert.isTrue(isFair);

      const kinds = Array.flatten(offers);
      const expected = kinds.length / 12;

      for (const kind of Card.RewardSchema.literals) {
        const times = Array.filter(kinds, (other) => other === kind).length;

        assert.closeTo(times, expected, expected * 0.15, kind);
      }
    })
  );

  it.effect("cada carta del mazo sale primera más o menos igual", () =>
    Effect.gen(function* fairDeals() {
      const fates = yield* Effect.forEach(Array.range(1, 4000), Run.castFate);

      const opening = Array.map(
        fates,
        (fate) => Run.start(fate).round.table[0]?.kind
      );

      const flowers = Array.filter(opening, (kind) => kind === "Flower").length;

      assert.closeTo(flowers, 500, 90);
    })
  );
});

const undoMoves = (fate: Fate.Fate, moves: readonly Move.Move[]) =>
  Option.map(Game.undo(fate, { moves, seed: 1 }), ({ game }) => game.moves);

describe("deshacer", () => {
  it("quita la última jugada, pero no un turno terminado", () => {
    const turned = cases.Turn.make({ card: first });

    assert.deepStrictEqual(undoMoves(inOrder, [turned]), Option.some([]));
    assert.deepStrictEqual(undoMoves(inOrder, []), Option.none());
    assert.deepStrictEqual(
      undoMoves(inOrder, [turned, endTurn]),
      Option.none()
    );
  });

  it("quita la activación entera, con lo que enderezó", () => {
    // Mazo en orden: Estrella, Estrella, Ojo; luego Ojo, Flor y Llama.
    const before = [
      ...Array.replicate(endTurn, 3),
      cases.Turn.make({ card: first }),
    ];

    const activation = [
      cases.Turn.make({ card: Card.IdSchema.make(5) }),
      cases.Straighten.make({ payWith: [], target: first }),
    ];

    assert.deepStrictEqual(
      undoMoves(inOrder, [...before, ...activation]),
      Option.some(before)
    );
  });

  describe("no enseña cartas del mazo", () => {
    it("ni al elegir carta entre rondas", () => {
      const { fate, moves } = secondRound("Cloud");
      const run = Result.getOrThrow(Game.replay(fate, moves));

      assert.strictEqual(run.number, 2);
      assert.strictEqual(run.round.table[0]?.kind, "Cloud");
      assert.deepStrictEqual(undoMoves(fate, moves), Option.none());
    });

    it("ni la que puso Nube, aunque lo de después sí se deshace", () => {
      const { fate, moves } = secondRound("Cloud");

      const drawn = [
        ...moves,
        cases.Turn.make({ card: Card.IdSchema.make(1) }),
        cases.DrawCard.make({ card: first }),
      ];

      const after = [
        ...drawn,
        cases.Turn.make({ card: Card.IdSchema.make(2) }),
      ];

      assert.isTrue(Result.isSuccess(Game.replay(fate, after)));
      assert.deepStrictEqual(undoMoves(fate, after), Option.some(drawn));
      assert.deepStrictEqual(undoMoves(fate, drawn), Option.none());
    });

    it("ni las que puso Lluvia", () => {
      const { fate, moves } = secondRound("Rain");

      const turned = [
        ...moves,
        cases.Turn.make({ card: Card.IdSchema.make(1) }),
        cases.Turn.make({ card: first }),
      ];

      const paid = [
        ...turned,
        cases.Straighten.make({ payWith: [], target: Card.IdSchema.make(1) }),
      ];

      assert.isTrue(Result.isSuccess(Game.replay(fate, paid)));
      assert.deepStrictEqual(undoMoves(fate, paid), Option.none());
      assert.isTrue(Option.isSome(undoMoves(fate, turned)));
    });
  });
});

describe("una partida guardada", () => {
  it("con una jugada ilegal no se reproduce", () => {
    const move = cases.Turn.make({ card: first });

    assert.isTrue(Result.isSuccess(Game.replay(inOrder, [move])));
    assert.isTrue(Result.isFailure(Game.replay(inOrder, [move, move])));
  });
});
