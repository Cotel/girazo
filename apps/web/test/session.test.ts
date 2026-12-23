import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option, Schema } from "effect";

import * as Session from "../src/session.ts";

const { cases } = Move.MoveSchema;

const id = (position: number) => Card.IdSchema.make(position);

const turn = (position: number) => cases.Turn.make({ card: id(position) });

const free = (position: number) =>
  cases.StraightenFree.make({ target: id(position) });

const endTurn = cases.EndTurn.make({});

const playAll = (session: Session.Session, moves: readonly Move.Move[]) =>
  Array.reduce(moves, session, (current, move) =>
    Option.match(Session.play(current, move), {
      onNone: () => current,
      onSome: (played) => played.session,
    })
  );

const save = { game: Game.start(7) };

const stored = Schema.fromJsonString(Session.SaveSchema);

const decode = Schema.decodeUnknownEffect(stored);

const encode = Schema.encodeEffect(stored);

/** The same game, with just enough points to pass the round. */
const withGoalReached = (session: Session.Session): Session.Session => ({
  ...session,
  run: {
    ...session.run,
    round: { ...session.run.round, points: Run.goalOf(session.run) },
  },
});

describe("the game in progress", () => {
  it.effect(
    "keeps a published Flower score until it is undone and tapped again",
    () =>
      Effect.gen(function* publishedFlower() {
        const game = { seed: 11, moves: [turn(0), turn(1), turn(2)] };
        const saved = yield* Session.resume(Option.some({ game }));
        const undone = Option.getOrThrow(Session.undo(saved));
        const played = playAll(undone, [turn(2)]);
        const text = yield* encode(Session.toSave(played));
        const storedGame = yield* decode(text);
        const reopened = yield* Session.resume(Option.some(storedGame));

        assert.strictEqual(saved.run.round.points, 9);
        assert.strictEqual(played.run.round.points, 11);
        assert.deepStrictEqual(reopened.run, played.run);
      })
  );

  it.effect(
    "a pending offer and a pick from the twelve-card pool still replay",
    () =>
      Effect.gen(function* originalOffers() {
        // Captured before Wind and Spring changed the seeded shuffle.
        const pending = yield* decode(
          '{"game":{"moves":[{"_tag":"EndTurn"},{"_tag":"EndTurn"},{"_tag":"EndTurn"},{"_tag":"EndTurn"}],"seed":7},"hasGivenUp":false}'
        );

        const chosen = yield* decode(
          '{"game":{"moves":[{"_tag":"EndTurn"},{"_tag":"EndTurn"},{"_tag":"EndTurn"},{"_tag":"EndTurn"},{"_tag":"AddCard","kind":"Rain"}],"seed":7},"hasGivenUp":false}'
        );

        const choosing = yield* Session.resume(Option.some(pending));
        const second = yield* Session.resume(Option.some(chosen));

        assert.deepStrictEqual(
          choosing.run.stage,
          Run.StageSchema.cases.Choosing.make({
            offer: ["Rain", "Sun", "Mouth"],
          })
        );
        assert.strictEqual(second.run.number, 2);
        assert.deepStrictEqual(
          Array.map(second.run.round.table, ({ kind }) => kind),
          ["Star", "Rain", "Eye"]
        );

        const text = yield* encode(Session.toSave(second));
        const saved = yield* decode(text);
        const reopened = yield* Session.resume(Option.some(saved));

        assert.deepStrictEqual(reopened.fate.offers[1], [
          "Wave",
          "Mountain",
          "Mouth",
        ]);
        assert.deepStrictEqual(reopened, second);
      })
  );

  it.effect("a new game keeps its larger reward pool after saving", () =>
    Effect.gen(function* expandedOffers() {
      const session = yield* Session.startNew;
      const text = yield* encode(Session.toSave(session));
      const saved = yield* decode(text);
      const resumed = yield* Session.resume(Option.some(saved));

      assert.strictEqual(
        resumed.game.rewardCount,
        Card.RewardSchema.literals.length
      );
      assert.deepStrictEqual(resumed.fate, session.fate);
    })
  );

  it.effect("reloading brings back the same table", () =>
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

  it.effect("an impossible saved game is replaced by a new one", () =>
    Effect.gen(function* brokenSave() {
      const broken = {
        game: { moves: [cases.StopStraightening.make({})], seed: 7 },
      };

      const session = yield* Session.resume(Option.some(broken));

      assert.deepStrictEqual(session.game.moves, []);
    })
  );

  it.effect("falling short of the points loses, and is remembered", () =>
    Effect.gen(function* lostRun() {
      // With seed 7 both Eyes are dealt first and pass the round by themselves.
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

  it.effect("a round lost only by freezing on turn 4 reopens", () =>
    Effect.gen(function* reopenedRound() {
      // Saved when each card frozen on turn 4 cost 2 points: it ended with 18.
      const lastTurn = [
        turn(0),
        turn(5),
        cases.Straighten.make({ payWith: [id(1)], target: id(2) }),
        cases.Straighten.make({ payWith: [id(4), id(5)], target: id(0) }),
        turn(2),
        turn(0),
        endTurn,
      ];

      const moves = [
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
        ...lastTurn,
      ];

      const session = yield* Session.resume(
        Option.some({ game: { moves, seed: 147 } })
      );

      assert.deepStrictEqual(session.game.moves, moves);
      assert.strictEqual(session.run.round.points, 24);
      assert.isTrue(Run.StageSchema.guards.Choosing(session.run.stage));
    })
  );

  it.effect("a game reopens even if Sprout could straighten more now", () =>
    Effect.gen(function* oldSprout() {
      // Saved when Sprout could not freeze what it straightens: at price 2
      // nothing was left to choose, so the save does not say it stopped.
      const moves = [
        turn(0),
        turn(1),
        cases.Straighten.make({ payWith: [], target: id(0) }),
        turn(2),
        turn(0),
      ];

      for (const [length, points] of [
        [4, 2],
        [5, 5],
      ] as const) {
        const game = { moves: Array.take(moves, length), seed: 101_229 };
        const session = yield* Session.resume(Option.some({ game }));

        assert.deepStrictEqual(session.game, {
          ...game,
          historicalMoves: length,
          movesBeforeBubble: length,
          movesBeforeLocks: length,
        });
        assert.strictEqual(session.run.round.points, points);
        assert.isTrue(
          Round.PhaseSchema.guards.Playing(session.run.round.phase)
        );
      }
    })
  );

  it.effect("points per turn are only those of the current round", () =>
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
