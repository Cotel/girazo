import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Effect, Option } from "effect";

import * as Session from "../src/session.ts";

const { cases } = Move.MoveSchema;

const endTurn = cases.EndTurn.make({});

const playAll = (session: Session.Session, moves: readonly Move.Move[]) =>
  Array.reduce(moves, session, (current, move) =>
    Option.match(Session.play(current, move), {
      onNone: () => current,
      onSome: (played) => played.session,
    })
  );

const save = { best: null, game: Game.start(7) };

describe("la partida en curso", () => {
  it.effect("al recargar vuelve la misma mesa", () =>
    Effect.gen(function* sameTable() {
      const session = yield* Session.resume(Option.some(save));

      const played = playAll(session, [
        cases.Turn.make({ card: Card.IdSchema.make(0) }),
      ]);

      const resumed = yield* Session.resume(
        Option.some(Session.toSave(played))
      );

      assert.strictEqual(played.game.moves.length, 1);
      assert.deepStrictEqual(resumed, played);
    })
  );

  it.effect("una partida guardada imposible se cambia por otra nueva", () =>
    Effect.gen(function* brokenSave() {
      const broken = {
        best: null,
        game: { moves: [cases.StopStraightening.make({})], seed: 7 },
      };

      const session = yield* Session.resume(Option.some(broken));

      assert.deepStrictEqual(session.game.moves, []);
    })
  );

  it.effect("repetir reparte lo mismo y recuerda la mejor ronda", () =>
    Effect.gen(function* repeatDeal() {
      const session = yield* Session.resume(Option.some(save));

      const finished = playAll(session, Array.replicate(endTurn, Round.TURNS));

      const again = Session.repeat(finished);

      assert.isTrue(Round.PhaseSchema.guards.Finished(finished.round.phase));
      assert.strictEqual(again.best, finished.round.points);
      assert.deepStrictEqual(again.round, session.round);
      assert.strictEqual(
        Session.pointsByTurn(finished).at(-1),
        finished.round.points
      );
    })
  );
});
