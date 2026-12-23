import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option, Result } from "effect";
import { TestClock } from "effect/testing";

import * as Browser from "./browser.ts";
import * as Contract from "./contract.ts";
import * as Outbox from "./outbox.ts";
import * as Replay from "./replay.ts";

const { cases } = Move.MoveSchema;
const id = (value: number) => Card.IdSchema.make(value);
const turn = (card: number) => cases.Turn.make({ card: id(card) });

const free = (target: number) =>
  cases.StraightenFree.make({ target: id(target) });

const aim = (target: number) => cases.Aim.make({ target: id(target) });
const end = cases.EndTurn.make({});

const firstRound = [
  turn(1),
  turn(0),
  aim(1),
  turn(1),
  turn(2),
  end,
  free(1),
  turn(1),
  turn(3),
  cases.StopStraightening.make({}),
  end,
  free(0),
  turn(0),
  aim(2),
  turn(2),
  end,
  free(1),
  turn(4),
  turn(1),
  turn(5),
  end,
  cases.AddCard.make({ kind: "Mountain" }),
];

const storage = (): Outbox.StoragePort => {
  const data = new Map<string, string>();

  return {
    read: (key) => data.get(key) ?? null,
    write: (key, value) => {
      data.set(key, value);
    },
  };
};

const snapshot = (store: Outbox.StoragePort) =>
  Option.getOrThrow(Contract.decode(store.read("girazo:history")));

describe("game history", () => {
  it.effect(
    "replays the recorded board, including the offer, the pick and surrender",
    () =>
      Effect.gen(function* recordRound() {
        const store = storage();

        const queue = Outbox.make(store, () =>
          Effect.succeed(new Response(null, { status: 204 }))
        );

        const record = Browser.recorder(store, queue, "#mark=1");
        let game = Game.start(5);
        const fate = yield* Game.castFate(game);
        let run = Run.start(fate);
        record({ game }, { fate, run });

        for (const move of firstRound) {
          const step = Result.getOrThrow(Run.play(fate, run, move));
          ({ run } = step);
          game = { ...Game.start(5), moves: Array.append(game.moves, move) };
          record({ game }, { fate, run });
        }

        const before = snapshot(store);
        const reload = Browser.recorder(store, queue, "#mark=0");
        reload({ game }, { fate, run });
        reload({ game, hasGivenUp: true }, { fate, run });
        const saved = snapshot(store);
        const verification = yield* Replay.verify(saved);

        assert.strictEqual(verification, "Verified");
        assert.strictEqual(saved.id, before.id);
        assert.isTrue(saved.marked);
        assert.strictEqual(saved.results.ending, "GaveUp");
        assert.deepStrictEqual(saved.results.rounds[0], {
          added: "Mountain",
          goal: 22,
          offer: ["Spark", "Lightning", "Mountain"],
          surplus: 7,
          turns: Array.map([11, 14, 21, 29], (points) => ({
            points,
            complete: true,
            price: 1,
          })),
        });

        const other = yield* Replay.verify({
          ...saved,
          edition: Contract.edition + 1,
        });

        const tampered = yield* Replay.verify({
          ...saved,
          results: before.results,
        });

        const illegal = yield* Replay.verify({
          ...saved,
          game: { ...game, moves: [turn(999)] },
        });

        assert.strictEqual(other, "OtherEdition");
        assert.strictEqual(tampered, "Invalid");
        assert.strictEqual(illegal, "Invalid");
        assert.isTrue(
          Option.isNone(
            Contract.decode(JSON.stringify({ ...saved, extra: "unexpected" }))
          )
        );
      })
  );

  it.effect(
    "keeps the latest undo offline, pauses on quota errors and retries after reload",
    () =>
      Effect.gen(function* offline() {
        const store = storage();
        let requests = 0;

        const failing = Outbox.make(store, () =>
          Effect.sync(() => {
            requests += 1;

            return new Response(null, { status: 429 });
          })
        );

        const record = Browser.recorder(store, failing, "");
        const game = Game.start(5);
        const fate = yield* Game.castFate(game);
        const run = Run.start(fate);
        record({ game }, { fate, run });
        const move = turn(1);
        const step = Result.getOrThrow(Run.play(fate, run, move));
        record({ game: { ...game, moves: [move] } }, { fate, run: step.run });
        const played = snapshot(store);
        record({ game }, { fate, run });
        yield* failing.drain;
        assert.strictEqual(requests, 1);

        yield* Effect.forkChild(failing.watch);
        yield* TestClock.adjust("12 minutes");
        assert.strictEqual(requests, 3);

        const sent: Contract.Snapshot[] = [];

        const restored = Outbox.make(store, (item) =>
          Effect.sync(() => {
            sent.push(item);

            return new Response(null, { status: 204 });
          })
        );

        yield* restored.drain;
        yield* restored.drain;

        assert.deepStrictEqual(sent, [snapshot(store)]);
        assert.strictEqual(sent[0]?.id, played.id);
        assert.strictEqual(sent[0]?.revision, played.revision + 1);
        assert.deepStrictEqual(sent[0]?.game.moves, []);
      })
  );
});
