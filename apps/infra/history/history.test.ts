import * as FileSystem from "node:fs";

import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option, Result, Schema } from "effect";
import { TestClock } from "effect/testing";

import * as Browser from "./browser.ts";
import * as Contract from "./contract.ts";
import * as Outbox from "./outbox.ts";
import * as Replay from "./replay.ts";
import * as Report from "./report.ts";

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
  cases.AddCard.make({ kind: "Igloo" }),
];

const read = (path: string) =>
  FileSystem.readFileSync(new URL(path, import.meta.url), "utf-8");

const decodeSave = Schema.decodeEffect(
  Schema.fromJsonString(Contract.SaveSchema)
);

/**
 * Sent by the code of older editions. Edition 1: one choosing in round 3, and
 * one won. Editions 2 and 3: one game in the middle of a turn, of a shop, and
 * over.
 */
const decodeSent = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Array(Contract.SnapshotSchema))
);

const accepted = () => Effect.succeed(new Response(null, { status: 204 }));

const storage = (): Outbox.StoragePort => {
  const data = new Map<string, string>();

  return {
    read: (key) => data.get(key) ?? null,
    write: (key, value) => {
      data.set(key, value);
    },
  };
};

const unavailable = () => Effect.succeed(new Response(null, { status: 503 }));

const snapshot = (store: Outbox.StoragePort) =>
  Option.getOrThrow(Contract.decode(store.read("girazo:history")));

const spentIn = ({ rounds }: Contract.Results) =>
  Array.map(Array.take(rounds, 4), ({ shop }) => shop?.spent);

describe("game history", () => {
  it.effect(
    "replays the recorded board, including the offer, the pick and surrender",
    () =>
      Effect.gen(function* recordRound() {
        const store = storage();

        const queue = Outbox.make(store, () =>
          Effect.succeed(new Response(null, { status: 204 }))
        );

        Browser.applyMark(store, "#mark=1");
        const { record } = Browser.recorder(store, queue);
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
        Browser.applyMark(store, "#mark=0");
        const reload = Browser.recorder(store, queue);
        reload.record({ game }, { fate, run });
        reload.record({ game, hasGivenUp: true }, { fate, run });
        const saved = snapshot(store);
        const verification = yield* Replay.verify(saved);

        assert.strictEqual(verification.verification, "Verified");
        assert.strictEqual(saved.id, before.id);
        assert.isTrue(saved.marked);
        assert.strictEqual(saved.results.ending, "GaveUp");
        assert.deepStrictEqual(saved.results.rounds[0], {
          added: "Igloo",
          goal: 22,
          offer: ["Rain", "Moon", "Igloo"],
          shop: { discarded: [], spent: 0 },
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

        assert.strictEqual(other.verification, "OtherEdition");
        assert.deepStrictEqual(tampered, {
          verification: "Invalid",
          reason: "ResultMismatch",
        });
        assert.deepStrictEqual(illegal, {
          verification: "Invalid",
          reason: "IllegalPlay",
        });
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

        const { record } = Browser.recorder(store, failing);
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

  it.effect("forks a stale tab and keeps both pending games when offline", () =>
    Effect.gen(function* tabs() {
      const store = storage();
      const first = Browser.recorder(store, Outbox.make(store, unavailable));
      const game = Game.start(5);
      const fate = yield* Game.castFate(game);
      const run = Run.start(fate);
      const board = { fate, run };

      first.record({ game }, board);
      const second = Browser.recorder(store, Outbox.make(store, unavailable));
      second.record({ game }, board);
      first.record({ game, hasGivenUp: true }, board);
      const finished = snapshot(store);
      const move = turn(1);
      const step = Result.getOrThrow(Run.play(fate, run, move));
      second.record(
        { game: { ...game, moves: [move] } },
        { fate, run: step.run }
      );
      const fork = snapshot(store);

      assert.notStrictEqual(finished.id, fork.id);
      assert.strictEqual(fork.revision, 1);

      const sent: Contract.Snapshot[] = [];

      const queue = Outbox.make(store, (item) =>
        Effect.sync(() => {
          sent.push(item);

          return new Response(null, { status: 204 });
        })
      );

      yield* queue.drain;

      assert.deepStrictEqual(sent, [finished, fork]);
    })
  );

  it.effect(
    "counts legacy games separately from invalid and foreign editions",
    () =>
      Effect.gen(function* editions() {
        const game = Game.start(5);
        const fate = yield* Game.castFate(game);
        const results = Option.getOrThrow(Replay.reconstruct(fate, { game }));

        const row = {
          game,
          results,
          edition: Contract.edition,
          marked: false,
          revision: 1,
          day: "2026-01-01",
          id: "00000000-0000-4000-8000-000000000001",
          verification: "Verified",
        } as const;

        const { removalPricing: _, ...dealtAt20 } = game;

        const beforeRising = { ...row, game: dealtAt20 } as const;

        const beforeShop = {
          ...row,
          game: { ...game, rewardCount: Card.rewardsBeforeShop.length },
        } as const;

        const beforePassives = {
          ...row,
          game: { ...game, rewardCount: Card.rewardsBeforePassives.length },
        } as const;

        const rows = [
          row,
          beforeRising,
          beforePassives,
          beforeShop,
          { ...row, game: { seed: game.seed, moves: [] } },
          {
            ...row,
            game: { ...game, rewardCount: Card.rewardsBeforeBubble.length },
          },
          { ...row, game: { ...game, moves: [end], historicalMoves: 1 } },
          { ...row, game: { ...game, moves: [end], movesBeforeLocks: 1 } },
          { ...row, game: { ...game, moves: [end], movesBeforeBubble: 1 } },
          { ...row, verification: "OtherEdition" },
          {
            day: row.day,
            verification: "Invalid",
            reason: "MalformedSnapshot",
          },
        ] as const;

        const others = { legacy: 5, invalid: 1, otherEdition: 4 };

        assert.deepStrictEqual(Report.classify(rows, 4), {
          ...others,
          verified: [row],
        });
        assert.deepStrictEqual(Report.classify(rows, 3), {
          ...others,
          verified: [beforeRising],
        });
        assert.deepStrictEqual(Report.classify(rows, 2), {
          ...others,
          verified: [beforePassives],
        });
        assert.deepStrictEqual(Report.classify(rows, 1), {
          ...others,
          verified: [beforeShop],
        });
      })
  );

  it.effect(
    "replays the old prefix once and continues with the current rules",
    () =>
      Effect.gen(function* oldSave() {
        const game = {
          ...Game.start(5),
          movesBeforeBubble: 6,
          moves: firstRound,
        };

        const fate = yield* Game.castFate(game);
        const expected = Result.getOrThrow(Game.replay(fate, game.moves, game));
        const recorded = Option.getOrThrow(Replay.reconstruct(fate, { game }));

        assert.strictEqual(recorded.rounds.length, expected.number);
        assert.strictEqual(
          recorded.rounds.at(-1)?.turns.at(-1)?.points,
          expected.round.points
        );
        assert.strictEqual(recorded.rounds[0]?.turns[0]?.points, 11);
      })
  );

  it.effect(
    "remembers a finished game across subsequent writes in other tabs",
    () =>
      Effect.gen(function* threeTabs() {
        const store = storage();

        const tab = () =>
          Browser.recorder(store, Outbox.make(store, unavailable));

        const game = Game.start(5);
        const fate = yield* Game.castFate(game);
        const board = { fate, run: Run.start(fate) };
        const first = tab();
        first.record({ game }, board);
        const second = tab();
        const third = tab();
        second.record({ game }, board);
        third.record({ game }, board);
        first.record({ game, hasGivenUp: true }, board);
        const finished = snapshot(store);

        const notify = () => {
          const change = {
            key: "girazo:history",
            newValue: store.read("girazo:history"),
          };

          second.onStorage(change);
          third.onStorage(change);
        };

        notify();

        const next = Game.start(7);
        const nextFate = yield* Game.castFate(next);
        first.record(
          { game: next },
          { fate: nextFate, run: Run.start(nextFate) }
        );
        notify();
        const move = turn(1);
        const { run } = Result.getOrThrow(Run.play(fate, board.run, move));
        const save = { game: { ...game, moves: [move] } };
        second.record({ game }, board);
        second.record(save, { fate, run });
        const fork = snapshot(store);
        third.onStorage({
          key: "girazo:history",
          newValue: store.read("girazo:history"),
        });
        third.record(save, { fate, run });
        const other = snapshot(store);

        assert.notStrictEqual(finished.id, fork.id);
        assert.notStrictEqual(finished.id, other.id);
        assert.notStrictEqual(fork.id, other.id);
      })
  );

  it.effect(
    "keeps a normal reload but forks when only the save rolled back",
    () =>
      Effect.gen(function* reload() {
        const store = storage();

        const tab = () =>
          Browser.recorder(store, Outbox.make(store, unavailable));

        const game = Game.start(5);
        const fate = yield* Game.castFate(game);
        const board = { fate, run: Run.start(fate) };
        const first = tab();
        first.record({ game }, board);
        const initial = snapshot(store);
        const resumed = tab();
        resumed.record({ game: Game.start(5) }, board);
        resumed.record({ game, hasGivenUp: true }, board);
        const finished = snapshot(store);

        assert.strictEqual(initial.id, finished.id);
        const stale = tab();
        stale.record({ game }, board);
        const recovered = snapshot(store);

        assert.notStrictEqual(recovered.id, finished.id);
        assert.strictEqual(recovered.revision, 1);
      })
  );

  it.effect(
    "records every purchase, and an undone removal leaves no trace",
    () =>
      Effect.gen(function* purchases() {
        const save = yield* decodeSave(
          read("../../web/test/fixtures/shop-game.json")
        );

        const fate = yield* Game.castFate(save.game);
        const store = storage();

        const { record } = Browser.recorder(
          store,
          Outbox.make(store, accepted)
        );

        const show = (moves: readonly Move.Move[]) => {
          const game = { ...save.game, moves };
          const run = Result.getOrThrow(Game.replay(fate, moves, game));
          record({ game }, { fate, run });

          return snapshot(store).results.rounds;
        };

        const { moves } = save.game;
        const renew = cases.RenewOffer.make({});
        const remove = cases.RemoveCard.make({ kind: "Star" });
        const opened = show(moves);
        show([...moves, remove]);
        const undone = show(moves);
        show([...moves, renew]);
        show([...moves, renew, remove]);

        const rounds = show([
          ...moves,
          renew,
          remove,
          cases.AddCard.make({ kind: "Spider" }),
        ]);

        const verification = yield* Replay.verify(snapshot(store));

        assert.deepStrictEqual(undone, opened);
        assert.deepStrictEqual(rounds[2], {
          added: "Spider",
          goal: 30,
          offer: ["Top", "Spider", "Arch"],
          removed: "Star",
          shop: { discarded: [["Scales", "RedArrows", "Moon"]], spent: 28 },
          surplus: 29,
          turns: opened[2]?.turns ?? [],
        });
        assert.strictEqual(rounds.length, 4);
        assert.strictEqual(verification.verification, "Verified");
        assert.deepStrictEqual(Report.shopping(rounds.slice(0, 3)), {
          visits: 3,
          visitsByChanges: [2, 1],
          removals: 1,
          skips: 0,
          meanMoney: 18.33,
          meanSpent: 9.33,
          meanUnspent: 9,
        });

        const maybeMoon = Array.findFirst(
          Report.cards(rounds),
          ({ card }) => card === "Moon"
        );

        const maybeSpider = Array.findFirst(
          Report.cards(rounds),
          ({ card }) => card === "Spider"
        );

        assert.deepStrictEqual(
          maybeMoon,
          Option.some({
            card: "Moon",
            offered: 2,
            offeredByBatch: [2, 0],
            picked: 1,
            removed: 0,
          })
        );
        assert.deepStrictEqual(
          maybeSpider,
          Option.some({
            card: "Spider",
            offered: 1,
            offeredByBatch: [0, 1],
            picked: 1,
            removed: 0,
          })
        );
      })
  );

  it.effect("records and counts a round left without a card", () =>
    Effect.gen(function* leftWithout() {
      const store = storage();

      const save = yield* decodeSave(
        read("../../web/test/fixtures/new-shop-game.json")
      );

      const { record } = Browser.recorder(store, Outbox.make(store, accepted));

      const fate = yield* Game.castFate(save.game);

      const moves = [
        ...save.game.moves,
        cases.RemoveCard.make({ kind: "Star" }),
        cases.SkipCard.make({}),
      ];

      for (const length of Array.range(save.game.moves.length, moves.length)) {
        const game = { ...save.game, moves: Array.take(moves, length) };
        const run = Result.getOrThrow(Game.replay(fate, game.moves, game));
        record({ game }, { fate, run });
      }

      const sent = snapshot(store);
      const { verification } = yield* Replay.verify(sent);
      const [first] = sent.results.rounds;

      assert.strictEqual(verification, "Verified");
      assert.deepStrictEqual(
        Contract.decode(JSON.stringify(sent)),
        Option.some(sent)
      );
      assert.strictEqual(sent.results.rounds.length, 2);
      assert.isTrue(first?.skipped);
      assert.strictEqual(first?.removed, "Star");
      assert.isUndefined(first?.added);

      const shop = Report.shopping(Array.take(sent.results.rounds, 1));

      const picked = Array.filter(
        Report.cards(sent.results.rounds),
        (card) => card.picked > 0
      );

      assert.strictEqual(shop?.visits, 1);
      assert.strictEqual(shop?.skips, 1);
      assert.strictEqual(shop?.removals, 1);
      assert.deepStrictEqual(picked, []);
    })
  );

  it.effect("verifies, continues and counts what edition 1 sent", () =>
    Effect.gen(function* firstEdition() {
      const sent = yield* decodeSent(read("fixtures/edition-1.json"));

      const pending = Option.getOrThrow(Array.head(sent));
      const chosen = Option.getOrThrow(Array.get(pending.results.rounds, 2));

      for (const old of sent) {
        const { verification } = yield* Replay.verify(old);
        const received = Contract.decode(JSON.stringify(old));

        assert.strictEqual(old.edition, 1);
        assert.strictEqual(verification, "Verified");
        assert.deepStrictEqual(received, Option.some(old));
        assert.isNull(Report.shopping(old.results.rounds));
      }

      const store = storage();
      store.write("girazo:history", JSON.stringify(pending));
      const { record } = Browser.recorder(store, Outbox.make(store, accepted));
      const fate = yield* Game.castFate(pending.game);

      const show = (moves: readonly Move.Move[]) => {
        const game = { ...pending.game, moves };
        const run = Result.getOrThrow(Game.replay(fate, moves, game));
        record({ game, hasGivenUp: false }, { fate, run });
      };

      show(pending.game.moves);
      show([...pending.game.moves, cases.RemoveCard.make({ kind: "Eye" })]);
      const continued = snapshot(store);
      const verdict = yield* Replay.verify(continued);

      assert.strictEqual(continued.id, pending.id);
      assert.strictEqual(continued.edition, 1);
      assert.strictEqual(continued.results.rounds.length, 4);
      assert.deepStrictEqual(continued.results.rounds[2], {
        ...chosen,
        removed: "Eye",
      });
      assert.strictEqual(verdict.verification, "Verified");
    })
  );

  it.effect.each([2, 3])(
    "verifies and continues what edition %i sent",
    (edition) =>
      Effect.gen(function* laterEditions() {
        const sent = yield* decodeSent(
          read(`fixtures/edition-${edition}.json`)
        );

        const over = Option.getOrThrow(Array.last(sent));

        for (const old of sent) {
          const { verification } = yield* Replay.verify(old);
          const received = Contract.decode(JSON.stringify(old));

          assert.strictEqual(old.edition, edition);
          assert.strictEqual(verification, "Verified");
          assert.deepStrictEqual(received, Option.some(old));

          const store = storage();
          store.write("girazo:history", JSON.stringify(old));

          const { record } = Browser.recorder(
            store,
            Outbox.make(store, accepted)
          );

          const fate = yield* Game.castFate(old.game);

          for (const length of Array.range(
            old.game.moves.length,
            over.game.moves.length
          )) {
            const game = {
              ...old.game,
              moves: Array.take(over.game.moves, length),
            };

            const run = Result.getOrThrow(Game.replay(fate, game.moves, game));
            record({ game }, { fate, run });
          }

          const continued = snapshot(store);

          assert.strictEqual(continued.id, old.id);
          assert.strictEqual(continued.edition, edition);
          assert.deepStrictEqual(continued.results, over.results);
        }
      })
  );

  it.effect("counts what each removal cost, by the price of its game", () =>
    Effect.gen(function* removalPrices() {
      const sent = yield* decodeSent(read("fixtures/edition-3.json"));
      const over = Option.getOrThrow(Array.last(sent));
      const game = { ...over.game, removalPricing: "Rising" } as const;
      const fate = yield* Game.castFate(game);
      const results = Option.getOrThrow(Replay.reconstruct(fate, { game }));

      const rising = { ...over, edition: Contract.edition, game, results };
      const verified = yield* Replay.verify(rising);
      const marked = yield* Replay.verify({ ...over, game });
      const unmarked = yield* Replay.verify({ ...rising, game: over.game });

      const mismatch = {
        verification: "Invalid",
        reason: "ResultMismatch",
      } as const;

      assert.deepStrictEqual(spentIn(over.results), [20, 20, 0, 8]);
      assert.deepStrictEqual(spentIn(results), [8, 16, 0, 8]);
      assert.strictEqual(verified.verification, "Verified");
      assert.deepStrictEqual(marked, mismatch);
      assert.deepStrictEqual(unmarked, mismatch);
    })
  );

  it.effect("sends what an older tab left, and leaves its queue alone", () =>
    Effect.gen(function* olderTab() {
      const first = yield* decodeSent(read("fixtures/edition-1.json"));
      const second = yield* decodeSent(read("fixtures/edition-2.json"));
      const third = yield* decodeSent(read("fixtures/edition-3.json"));
      const store = storage();
      store.write("girazo:outbox", JSON.stringify(first));
      store.write("girazo:outbox:2", JSON.stringify(second));
      store.write("girazo:outbox:3", JSON.stringify(third));
      const sent: Contract.Snapshot[] = [];

      const queue = Outbox.make(store, (item) =>
        Effect.sync(() => {
          sent.push(item);

          return new Response(null, { status: 204 });
        })
      );

      const adopted = [
        store.read("girazo:outbox"),
        store.read("girazo:outbox:2"),
        store.read("girazo:outbox:3"),
      ];

      yield* queue.drain;

      const { record } = Browser.recorder(
        store,
        Outbox.make(store, unavailable)
      );

      const game = Game.start(5);
      const fate = yield* Game.castFate(game);
      const run = Run.start(fate);
      record({ game }, { fate, run });
      record({ game, hasGivenUp: true }, { fate, run });

      assert.deepStrictEqual(sent, [...first, ...second, ...third]);
      assert.deepStrictEqual(adopted, ["[]", "[]", "[]"]);
      assert.strictEqual(store.read("girazo:outbox"), "[]");
      assert.strictEqual(store.read("girazo:outbox:2"), "[]");
      assert.strictEqual(store.read("girazo:outbox:3"), "[]");
    })
  );
});
