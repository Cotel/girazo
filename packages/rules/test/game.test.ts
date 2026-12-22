import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Result } from "effect";

import * as Card from "../src/card.ts";
import * as Game from "../src/game.ts";
import * as Move from "../src/move.ts";

const { cases } = Move.MoveSchema;

const first = Card.IdSchema.make(0);

describe("la partida", () => {
  it.effect("la misma semilla reparte siempre lo mismo", () =>
    Effect.gen(function* sameSeed() {
      const order = yield* Game.shuffle(7);
      const again = yield* Game.shuffle(7);
      const other = yield* Game.shuffle(8);

      assert.deepStrictEqual(order, again);
      assert.notDeepEqual(order, other);
      assert.sameMembers([...order], [...Card.deck]);
    })
  );

  it("deshacer quita la última jugada, pero no un turno terminado", () => {
    const turned = {
      ...Game.start(1),
      moves: [cases.Turn.make({ card: first })],
    };

    const ended = {
      ...turned,
      moves: [...turned.moves, cases.EndTurn.make({})],
    };

    assert.deepStrictEqual(Game.undo(turned), Option.some(Game.start(1)));
    assert.isTrue(Option.isNone(Game.undo(ended)));
    assert.isTrue(Option.isNone(Game.undo(Game.start(1))));
  });

  it("deshacer quita la activación entera, con lo que enderezó", () => {
    const activated = {
      ...Game.start(1),
      moves: [
        cases.Turn.make({ card: first }),
        cases.Turn.make({ card: Card.IdSchema.make(1) }),
        cases.Straighten.make({ payWith: [], target: first }),
        cases.StopStraightening.make({}),
      ],
    };

    assert.deepStrictEqual(
      Game.undo(activated),
      Option.some({ ...activated, moves: Array.take(activated.moves, 1) })
    );
  });

  it("una partida guardada con una jugada ilegal no se reproduce", () => {
    const move = cases.Turn.make({ card: first });

    assert.isTrue(Result.isSuccess(Game.replay(Card.deck, [move])));
    assert.isTrue(
      Result.isFailure(Game.replay(Card.deck, Array.make(move, move)))
    );
  });
});
