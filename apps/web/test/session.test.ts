import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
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

const save = { game: Game.start(7) };

/** La misma partida, con los puntos justos para pasar la ronda. */
const withGoalReached = (session: Session.Session): Session.Session => ({
  ...session,
  run: {
    ...session.run,
    round: { ...session.run.round, points: Run.goalOf(session.run) },
  },
});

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
        game: { moves: [cases.StopStraightening.make({})], seed: 7 },
      };

      const session = yield* Session.resume(Option.some(broken));

      assert.deepStrictEqual(session.game.moves, []);
    })
  );

  it.effect("si no se llega a los puntos, se pierde y se recuerda", () =>
    Effect.gen(function* lostRun() {
      // Con la semilla 7 los dos Ojos salen de mano y pasan la ronda solos.
      const session = yield* Session.resume(
        Option.some({ game: Game.start(1) })
      );

      const lost = playAll(session, Array.replicate(endTurn, Round.TURNS));

      const resumed = yield* Session.resume(Option.some(Session.toSave(lost)));

      assert.isTrue(Run.StageSchema.guards.Lost(lost.run.stage));
      assert.deepStrictEqual(resumed, lost);
      assert.strictEqual(
        Session.pointsByTurn(lost).at(-1),
        lost.run.round.points
      );
    })
  );

  it.effect("los puntos por turno son solo los de la ronda en curso", () =>
    Effect.gen(function* onlyThisRound() {
      const session = yield* Session.resume(Option.some(save));

      const chosen = playAll(
        withGoalReached(session),
        Array.replicate(endTurn, Round.TURNS)
      );

      const offer = Run.StageSchema.guards.Choosing(chosen.run.stage)
        ? chosen.run.stage.offer
        : [];

      const next = playAll(
        chosen,
        Array.map(Array.take(offer, 1), (kind) => cases.AddCard.make({ kind }))
      );

      assert.strictEqual(offer.length, 3);
      assert.strictEqual(next.run.number, 2);
      assert.strictEqual(next.run.deck.length, 9);
      assert.deepStrictEqual(Session.pointsByTurn(next), []);
      assert.isTrue(Option.isNone(Session.undo(next)));
    })
  );
});
