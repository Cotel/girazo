import { assert, describe, it } from "@effect/vitest";
import type * as Contract from "@girazo/history/contract";
import { Array, Effect, Stream } from "effect";
import type { Layer, Scope } from "effect";

import * as Archive from "../src/archive.ts";
import * as History from "../src/history.ts";

export interface Store {
  readonly layer: Layer.Layer<Archive.Archive | History.History>;
  /** Makes every stored game look as if it had arrived on that day. */
  readonly backdate: (day: string) => Effect.Effect<void>;
}

export const snapshot = (index: number, revision: number, seed = 5) =>
  ({
    id: `00000000-0000-4000-8000-${`${index}`.padStart(12, "0")}`,
    edition: 1,
    game: { moves: [], rewardCount: 23, seed },
    marked: false,
    results: { ending: "Incomplete", rounds: [] },
    revision,
  }) satisfies Contract.Snapshot;

const stored = Effect.gen(function* stored() {
  const { games } = yield* Archive.Archive;

  return yield* Stream.runCollect(games);
});

/** What any store of games must do. A new one passes this, unchanged. */
export const verify = (
  name: string,
  open: Effect.Effect<Store, never, Scope.Scope>
) => {
  describe(`${name} keeps the storage contract`, () => {
    it.effect("keeps one game on retries, ties and late deliveries", () =>
      Effect.gen(function* deliveries() {
        const { backdate, layer } = yield* open;

        yield* Effect.gen(function* deliver() {
          const history = yield* History.History;
          yield* history.record(snapshot(1, 1));
          yield* backdate("2025-01-01");
          yield* history.record(snapshot(1, 3));
          yield* history.record(snapshot(1, 3));
          yield* history.record(snapshot(1, 3, 7));
          yield* history.record(snapshot(1, 2));

          const games = yield* stored;

          assert.deepStrictEqual(games, [
            { day: "2025-01-01", snapshot: JSON.stringify(snapshot(1, 3)) },
          ]);
        }).pipe(Effect.provide(layer));
      })
    );

    it.effect("reads back every game once, however many there are", () =>
      Effect.gen(function* readAll() {
        const { layer } = yield* open;

        yield* Effect.gen(function* fill() {
          const before = yield* stored;
          const history = yield* History.History;
          const games = Array.makeBy(64, (index) => snapshot(index, 1));
          yield* Effect.forEach(games, history.record);
          const after = yield* stored;

          assert.deepStrictEqual(before, []);
          assert.deepStrictEqual(
            Array.map(after, (game) => game.snapshot),
            Array.map(games, (game) => JSON.stringify(game))
          );
        }).pipe(Effect.provide(layer));
      })
    );
  });
};
