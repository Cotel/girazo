import * as FileSystem from "node:fs";

import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import {
  Array,
  Context,
  Effect,
  Fiber,
  Layer,
  Option,
  Result,
  Schema,
} from "effect";
import { SecureRandom } from "effect/crypto";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";

import * as Contract from "../src/contract.ts";
import * as Courier from "../src/courier.ts";
import * as Outbox from "../src/outbox.ts";
import * as Recorder from "../src/recorder.ts";
import * as Replay from "../src/replay.ts";
import * as Report from "../src/report.ts";

const { cases } = Move.MoveSchema;
const id = (value: number) => Card.IdSchema.make(value);
const turn = (card: number) => cases.Turn.make({ card: id(card) });

const free = (target: number) =>
  cases.StraightenFree.make({ target: id(target) });

const aim = (target: number) => cases.Aim.make({ target: id(target) });
const end = cases.EndTurn.make({});

/** With the deck that brings the cards these moves play. */
const dealt = Game.start(5, Card.starterDeckWithFlower.length);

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
 * one won. The later ones: one game in the middle of a turn, of a shop, and
 * over.
 */
const decodeSent = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Array(Contract.SnapshotSchema))
);

const oldQueues = [
  "girazo:outbox",
  "girazo:outbox:2",
  "girazo:outbox:3",
  "girazo:outbox:4",
  "girazo:outbox:5",
];

type Send = Courier.Courier["Service"]["send"];

const answer =
  (status: number): Send =>
  () =>
    Effect.succeedSome(status);

const accepted = answer(204);
const unavailable = answer(503);

const storage = Effect.map(
  Layer.build(Layer.fresh(KeyValueStore.layerMemory)),
  Context.get(KeyValueStore.KeyValueStore)
);

const openOutbox = (store: KeyValueStore.KeyValueStore, send: Send) =>
  Outbox.make.pipe(
    Effect.provideService(KeyValueStore.KeyValueStore, store),
    Effect.provideService(Courier.Courier, { send })
  );

const openRecorder = (
  store: KeyValueStore.KeyValueStore,
  outbox: Outbox.Outbox["Service"]
) =>
  Recorder.make.pipe(
    Effect.provideService(KeyValueStore.KeyValueStore, store),
    Effect.provideService(Outbox.Outbox, outbox),
    Effect.provide(SecureRandom.layerWebCrypto)
  );

const openTab = (store: KeyValueStore.KeyValueStore, send: Send) =>
  Effect.flatMap(openOutbox(store, send), (outbox) =>
    openRecorder(store, outbox)
  );

const snapshot = (store: KeyValueStore.KeyValueStore) =>
  Effect.map(store.get("girazo:history"), (stored) =>
    Option.getOrThrow(Contract.decode(stored))
  );

const spentIn = ({ rounds }: Contract.Results) =>
  Array.map(Array.take(rounds, 4), ({ shop }) => shop?.spent);

describe("game history", () => {
  it.effect(
    "replays the recorded board, including the offer, the pick and surrender",
    () =>
      Effect.gen(function* recordRound() {
        const store = yield* storage;

        const queue = yield* openOutbox(store, accepted);
        const { applyMark, record } = yield* openRecorder(store, queue);
        yield* applyMark("#mark=1");
        let game = dealt;
        const fate = yield* Game.castFate(game);
        let run = Run.start(fate);
        yield* record({ game }, { fate, run });

        for (const move of firstRound) {
          const step = Result.getOrThrow(Run.play(fate, run, move));
          ({ run } = step);
          game = { ...dealt, moves: Array.append(game.moves, move) };
          yield* record({ game }, { fate, run });
        }

        const before = yield* snapshot(store);
        yield* applyMark("#mark=0");
        const reload = yield* openRecorder(store, queue);
        yield* reload.record({ game }, { fate, run });
        yield* reload.record({ game, hasGivenUp: true }, { fate, run });
        const saved = yield* snapshot(store);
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
        const store = yield* storage;
        let requests = 0;

        const failing = yield* openOutbox(store, () =>
          Effect.sync(() => {
            requests += 1;

            return Option.some(429);
          })
        );

        const { record } = yield* openRecorder(store, failing);
        const game = Game.start(5);
        const fate = yield* Game.castFate(game);
        const run = Run.start(fate);
        yield* record({ game }, { fate, run });
        const move = turn(1);
        const step = Result.getOrThrow(Run.play(fate, run, move));
        yield* record(
          { game: { ...game, moves: [move] } },
          { fate, run: step.run }
        );
        const played = yield* snapshot(store);
        yield* record({ game }, { fate, run });
        yield* failing.drain;
        assert.strictEqual(requests, 1);

        yield* Effect.forkChild(failing.watch);
        yield* TestClock.adjust("12 minutes");
        assert.strictEqual(requests, 3);

        const sent: Contract.Snapshot[] = [];

        const restored = yield* openOutbox(store, (item) =>
          Effect.sync(() => {
            sent.push(item);

            return Option.some(204);
          })
        );

        yield* restored.drain;
        yield* restored.drain;

        const last = yield* snapshot(store);
        assert.deepStrictEqual(sent, [last]);
        assert.strictEqual(sent[0]?.id, played.id);
        assert.strictEqual(sent[0]?.revision, played.revision + 1);
        assert.deepStrictEqual(sent[0]?.game.moves, []);
      })
  );

  it.effect("forks a stale tab and keeps both pending games when offline", () =>
    Effect.gen(function* tabs() {
      const store = yield* storage;
      const first = yield* openTab(store, unavailable);
      const game = Game.start(5);
      const fate = yield* Game.castFate(game);
      const run = Run.start(fate);
      const board = { fate, run };

      yield* first.record({ game }, board);
      const second = yield* openTab(store, unavailable);
      yield* second.record({ game }, board);
      yield* first.record({ game, hasGivenUp: true }, board);
      const finished = yield* snapshot(store);
      const move = turn(1);
      const step = Result.getOrThrow(Run.play(fate, run, move));
      yield* second.record(
        { game: { ...game, moves: [move] } },
        { fate, run: step.run }
      );
      const fork = yield* snapshot(store);

      assert.notStrictEqual(finished.id, fork.id);
      assert.strictEqual(fork.revision, 1);

      const sent: Contract.Snapshot[] = [];

      const queue = yield* openOutbox(store, (item) =>
        Effect.sync(() => {
          sent.push(item);

          return Option.some(204);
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

        const { topCounts: _, ...dealtBeforeTop } = game;

        const beforeTop = { ...row, game: dealtBeforeTop } as const;

        const { starterCount: __, ...dealtBeforeReturns } = dealtBeforeTop;

        const beforeReturns = { ...row, game: dealtBeforeReturns } as const;

        const { removalPricing: ___, ...dealtAt20 } = dealtBeforeReturns;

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
          beforeTop,
          beforeReturns,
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

        const others = { legacy: 5, invalid: 1, otherEdition: 6 };

        assert.deepStrictEqual(Report.classify(rows, 6), {
          ...others,
          verified: [row],
        });
        assert.deepStrictEqual(Report.classify(rows, 5), {
          ...others,
          verified: [beforeTop],
        });
        assert.deepStrictEqual(Report.classify(rows, 4), {
          ...others,
          verified: [beforeReturns],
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

  it.effect("counts in no edition the marks that none of them deals", () =>
    Effect.gen(function* mixedMarks() {
      const sent = yield* decodeSent(read("fixtures/edition-4.json"));
      const over = Option.getOrThrow(Array.last(sent));

      const { removalPricing: _, ...withoutPricing } = Game.start(5);

      const mixed = [
        { ...over.game, starterCount: 8 },
        { ...over.game, topCounts: "Itself" },
        withoutPricing,
      ] as const;

      const rows = Array.map(
        mixed,
        (game) =>
          ({
            ...over,
            day: "2026-01-01",
            game,
            verification: "Verified",
          }) as const
      );

      for (const edition of Report.EditionSchema.literals) {
        assert.deepStrictEqual(Report.classify(rows, edition), {
          invalid: 0,
          legacy: rows.length,
          otherEdition: 0,
          verified: [],
        });
      }
    })
  );

  it.effect(
    "replays the old prefix once and continues with the current rules",
    () =>
      Effect.gen(function* oldSave() {
        const game = {
          ...dealt,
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
        const store = yield* storage;

        const tab = openTab(store, unavailable);

        const game = Game.start(5);
        const fate = yield* Game.castFate(game);
        const board = { fate, run: Run.start(fate) };
        const first = yield* tab;
        yield* first.record({ game }, board);
        const second = yield* tab;
        const third = yield* tab;
        yield* second.record({ game }, board);
        yield* third.record({ game }, board);
        yield* first.record({ game, hasGivenUp: true }, board);
        const finished = yield* snapshot(store);

        const lastChange = Effect.map(
          store.get("girazo:history"),
          (stored) => ({
            key: "girazo:history",
            newValue: stored ?? null,
          })
        );

        const notify = Effect.gen(function* notify() {
          const change = yield* lastChange;

          yield* second.noticeChange(change);
          yield* third.noticeChange(change);
        });

        yield* notify;

        const next = Game.start(7);
        const nextFate = yield* Game.castFate(next);
        yield* first.record(
          { game: next },
          { fate: nextFate, run: Run.start(nextFate) }
        );
        yield* notify;
        const move = turn(1);
        const { run } = Result.getOrThrow(Run.play(fate, board.run, move));
        const save = { game: { ...game, moves: [move] } };
        yield* second.record({ game }, board);
        yield* second.record(save, { fate, run });
        const fork = yield* snapshot(store);
        yield* Effect.flatMap(lastChange, third.noticeChange);
        yield* third.record(save, { fate, run });
        const other = yield* snapshot(store);

        assert.notStrictEqual(finished.id, fork.id);
        assert.notStrictEqual(finished.id, other.id);
        assert.notStrictEqual(fork.id, other.id);
      })
  );

  it.effect(
    "keeps a normal reload but forks when only the save rolled back",
    () =>
      Effect.gen(function* reload() {
        const store = yield* storage;

        const tab = openTab(store, unavailable);

        const game = Game.start(5);
        const fate = yield* Game.castFate(game);
        const board = { fate, run: Run.start(fate) };
        const first = yield* tab;
        yield* first.record({ game }, board);
        const initial = yield* snapshot(store);
        const resumed = yield* tab;
        yield* resumed.record({ game: Game.start(5) }, board);
        yield* resumed.record({ game, hasGivenUp: true }, board);
        const finished = yield* snapshot(store);

        assert.strictEqual(initial.id, finished.id);
        const stale = yield* tab;
        yield* stale.record({ game }, board);
        const recovered = yield* snapshot(store);

        assert.notStrictEqual(recovered.id, finished.id);
        assert.strictEqual(recovered.revision, 1);
      })
  );

  it.effect(
    "records every purchase, and an undone removal leaves no trace",
    () =>
      Effect.gen(function* purchases() {
        const save = yield* decodeSave(read("fixtures/shop-game.json"));

        const fate = yield* Game.castFate(save.game);
        const store = yield* storage;

        const { record } = yield* openTab(store, accepted);

        const show = Effect.fnUntraced(function* show(
          moves: readonly Move.Move[]
        ) {
          const game = { ...save.game, moves };
          const run = Result.getOrThrow(Game.replay(fate, moves, game));
          yield* record({ game }, { fate, run });

          const { results } = yield* snapshot(store);

          return results.rounds;
        });

        const { moves } = save.game;
        const renew = cases.RenewOffer.make({});
        const remove = cases.RemoveCard.make({ kind: "Star" });
        const opened = yield* show(moves);
        yield* show([...moves, remove]);
        const undone = yield* show(moves);
        yield* show([...moves, renew]);
        yield* show([...moves, renew, remove]);

        const rounds = yield* show([
          ...moves,
          renew,
          remove,
          cases.AddCard.make({ kind: "Spider" }),
        ]);

        const verification = yield* Effect.flatMap(
          snapshot(store),
          Replay.verify
        );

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
      const store = yield* storage;

      const save = yield* decodeSave(
        read("../../../apps/web/test/fixtures/new-shop-game.json")
      );

      const { record } = yield* openTab(store, accepted);

      const fate = yield* Game.castFate(save.game);

      const moves = [
        ...save.game.moves,
        cases.RemoveCard.make({ kind: "Star" }),
        cases.SkipCard.make({}),
      ];

      for (const length of Array.range(save.game.moves.length, moves.length)) {
        const game = { ...save.game, moves: Array.take(moves, length) };
        const run = Result.getOrThrow(Game.replay(fate, game.moves, game));
        yield* record({ game }, { fate, run });
      }

      const sent = yield* snapshot(store);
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

      const store = yield* storage;
      yield* store.set("girazo:history", JSON.stringify(pending));
      const { record } = yield* openTab(store, accepted);
      const fate = yield* Game.castFate(pending.game);

      const show = Effect.fnUntraced(function* show(
        moves: readonly Move.Move[]
      ) {
        const game = { ...pending.game, moves };
        const run = Result.getOrThrow(Game.replay(fate, moves, game));
        yield* record({ game, hasGivenUp: false }, { fate, run });
      });

      yield* show(pending.game.moves);
      yield* show([
        ...pending.game.moves,
        cases.RemoveCard.make({ kind: "Eye" }),
      ]);
      const continued = yield* snapshot(store);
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

  it.effect.each([2, 3, 4, 5])(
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

          const store = yield* storage;
          yield* store.set("girazo:history", JSON.stringify(old));
          const { record } = yield* openTab(store, accepted);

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
            yield* record({ game }, { fate, run });
          }

          const continued = yield* snapshot(store);

          assert.strictEqual(continued.id, old.id);
          assert.strictEqual(continued.edition, edition);
          assert.deepStrictEqual(continued.results, over.results);
        }
      })
  );

  // The rules of today accept the moves of both too, and give other points.
  it.effect.each([
    { edition: 4, mark: { starterCount: 8 } },
    { edition: 5, mark: { topCounts: "Itself" } },
  ] as const)("tells how effects score by $mark", ({ edition, mark }) =>
    Effect.gen(function* scoringRules() {
      const sent = yield* decodeSent(read(`fixtures/edition-${edition}.json`));
      const midTurn = Option.getOrThrow(Array.head(sent));
      const game = { ...midTurn.game, ...mark };
      const fate = yield* Game.castFate(game);
      const results = Option.getOrThrow(Replay.reconstruct(fate, { game }));
      const marked = yield* Replay.verify({ ...midTurn, game });

      const verified = yield* Replay.verify({
        ...midTurn,
        edition: Contract.edition,
        game,
        results,
      });

      assert.notDeepEqual(results, midTurn.results);
      assert.strictEqual(verified.verification, "Verified");
      assert.deepStrictEqual(marked, {
        verification: "Invalid",
        reason: "ResultMismatch",
      });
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
      const fourth = yield* decodeSent(read("fixtures/edition-4.json"));

      // With all of this one there would be more games than the queue keeps.
      const [fifth] = yield* decodeSent(read("fixtures/edition-5.json"));

      const store = yield* storage;
      yield* store.set("girazo:outbox", JSON.stringify(first));
      yield* store.set("girazo:outbox:2", JSON.stringify(second));
      yield* store.set("girazo:outbox:3", JSON.stringify(third));
      yield* store.set("girazo:outbox:4", JSON.stringify(fourth));
      yield* store.set("girazo:outbox:5", JSON.stringify([fifth]));
      const sent: Contract.Snapshot[] = [];

      const queue = yield* openOutbox(store, (item) =>
        Effect.sync(() => {
          sent.push(item);

          return Option.some(204);
        })
      );

      const adopted = yield* Effect.forEach(oldQueues, store.get);
      yield* queue.drain;

      const { record } = yield* openTab(store, unavailable);

      const game = Game.start(5);
      const fate = yield* Game.castFate(game);
      const run = Run.start(fate);
      yield* record({ game }, { fate, run });
      yield* record({ game, hasGivenUp: true }, { fate, run });

      const emptied = yield* Effect.forEach(oldQueues, store.get);

      assert.deepStrictEqual(sent, [
        ...first,
        ...second,
        ...third,
        ...fourth,
        fifth,
      ]);
      assert.deepStrictEqual(adopted, Array.replicate("[]", oldQueues.length));
      assert.deepStrictEqual(emptied, Array.replicate("[]", oldQueues.length));
    })
  );

  it.effect(
    "starts to send at once, before the page that asked goes away",
    () =>
      Effect.gen(function* leaving() {
        const store = yield* storage;

        const [game] = yield* decodeSent(read("fixtures/edition-1.json"));

        const sent: Contract.Snapshot[] = [];

        const outbox = yield* openOutbox(store, (item) => {
          sent.push(item);

          return Effect.never;
        });

        const waiting = Option.getOrThrow(Option.fromNullishOr(game));
        yield* outbox.enqueue(waiting);

        const fiber = yield* Effect.forkChild(outbox.drain, {
          startImmediately: true,
        });

        const atOnce = sent.length;

        yield* Fiber.interrupt(fiber);

        assert.strictEqual(atOnce, 1);
      })
  );

  it.effect("records and sends when the browser refuses to store", () =>
    Effect.gen(function* refused() {
      const refusal = new KeyValueStore.KeyValueStoreError({
        message: "Refused",
        method: "set",
      });

      const store = KeyValueStore.makeStringOnly({
        clear: Effect.fail(refusal),
        clearPrefix: () => Effect.fail(refusal),
        get: () => Effect.fail(refusal),
        keys: Effect.fail(refusal),
        remove: () => Effect.fail(refusal),
        set: () => Effect.fail(refusal),
        size: Effect.fail(refusal),
      });

      const sent: Contract.Snapshot[] = [];

      const outbox = yield* openOutbox(store, (item) =>
        Effect.sync(() => {
          sent.push(item);

          return Option.some(204);
        })
      );

      const { record } = yield* openRecorder(store, outbox);
      const game = Game.start(5);
      const fate = yield* Game.castFate(game);
      const board = { fate, run: Run.start(fate) };
      yield* record({ game }, board);
      yield* record({ game, hasGivenUp: true }, board);
      yield* outbox.drain;

      assert.deepStrictEqual(
        Array.map(sent, ({ results, revision }) => [results.ending, revision]),
        [["GaveUp", 2]]
      );
    })
  );
});
