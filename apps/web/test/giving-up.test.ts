import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option, Schema } from "effect";

import * as Session from "../src/session.ts";

const { cases } = Move.MoveSchema;
const { guards } = Run.StageSchema;

const endTurn = cases.EndTurn.make({});

const decode = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Session.SaveSchema)
);

const encode = Schema.encodeEffect(Schema.fromJsonString(Session.SaveSchema));

/** Opens a game as it was stored before giving up existed. */
const openOld = Effect.fn("openOld")(function* openOldSave(
  seed: number,
  moves: readonly Move.Move[]
) {
  const save = yield* decode(JSON.stringify({ game: { moves, seed } }));

  return yield* Session.resume(Option.some(save));
});

const reload = Effect.fn("reload")(function* reloadSession(
  session: Session.Session
) {
  const text = yield* encode(Session.toSave(session));
  const save = yield* decode(text);

  return yield* Session.resume(Option.some(save));
});

const id = (position: number) => Card.IdSchema.make(position);

const turn = (position: number) => cases.Turn.make({ card: id(position) });

const free = (position: number) =>
  cases.StraightenFree.make({ target: id(position) });

/** With seed 147 these moves pass the first round. */
const passing = [
  turn(1),
  turn(0),
  turn(2),
  endTurn,
  free(0),
  turn(0),
  turn(3),
  endTurn,
  free(1),
  turn(1),
  turn(4),
  endTurn,
  free(0),
  turn(0),
  turn(5),
  cases.Straighten.make({ payWith: [id(1)], target: id(2) }),
  cases.Straighten.make({ payWith: [id(4), id(5)], target: id(0) }),
  turn(2),
  turn(0),
  endTurn,
];

describe("giving up", () => {
  it.effect("a game saved before it existed opens as it was", () =>
    Effect.gen(function* oldSave() {
      const session = yield* openOld(7, [turn(0)]);

      assert.deepStrictEqual(session.game, {
        historicalMoves: 1,
        moves: [turn(0)],
        movesBeforeBubble: 1,
        movesBeforeLocks: 1,
        seed: 7,
      });
      assert.isTrue(guards.Playing(session.run.stage));
      assert.isTrue(Option.isNone(session.maybeLeftAt));
      assert.isTrue(Option.isSome(Session.undo(session)));
    })
  );

  it.effect("in the middle of a round ends the game for good", () =>
    Effect.gen(function* midRound() {
      const session = yield* openOld(7, [turn(0)]);
      const left = Session.giveUp(session);
      const reloaded = yield* reload(left);

      assert.isTrue(guards.Lost(left.run.stage));
      assert.isTrue(Option.exists(left.maybeLeftAt, guards.Playing));
      assert.deepStrictEqual(left.game, session.game);
      assert.isTrue(Option.isNone(Session.play(left, endTurn)));
      assert.isTrue(Option.isNone(Session.undo(left)));
      assert.deepStrictEqual(reloaded, left);
    })
  );

  it.effect("on the last turn counts the points of that turn", () =>
    Effect.gen(function* lastTurn() {
      const session = yield* openOld(147, Array.dropRight(passing, 1));
      const left = Session.giveUp(session);

      const byTurn = Session.pointsByTurn(left);

      assert.strictEqual(byTurn.length, Round.TURNS);
      assert.strictEqual(byTurn.at(-1), left.run.round.points);
    })
  );

  it.effect("between rounds keeps the four turns and takes no card", () =>
    Effect.gen(function* betweenRounds() {
      const session = yield* openOld(147, passing);
      const left = Session.giveUp(session);
      const reloaded = yield* reload(left);

      const offer = guards.Choosing(session.run.stage)
        ? session.run.stage.offer
        : [];

      const taken = Array.filter(offer, (kind) =>
        Option.isSome(Session.play(left, cases.AddCard.make({ kind })))
      );

      assert.strictEqual(offer.length, 3);
      assert.deepStrictEqual(taken, []);
      assert.isTrue(Option.exists(left.maybeLeftAt, guards.Choosing));
      assert.strictEqual(Session.pointsByTurn(left).length, Round.TURNS);
      assert.deepStrictEqual(reloaded, left);
    })
  );

  it.effect("does nothing once the game is lost", () =>
    Effect.gen(function* alreadyLost() {
      const lost = yield* openOld(1, Array.replicate(endTurn, Round.TURNS));

      assert.isTrue(guards.Lost(lost.run.stage));
      assert.deepStrictEqual(Session.giveUp(lost), lost);
    })
  );
});
