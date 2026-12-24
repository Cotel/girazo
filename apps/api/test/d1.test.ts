import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";

import * as D1Archive from "../src/d1/archive.ts";
import * as D1 from "../src/d1/layer.ts";
import * as History from "../src/history.ts";
import * as Sqlite from "./sqlite.ts";
import * as StorageContract from "./storage-contract.ts";

const decodeRows = Schema.decodeUnknownSync(Schema.Array(D1Archive.RowSchema));

const open = Effect.map(Sqlite.open, (database): StorageContract.Store => ({
  backdate: (day) =>
    Effect.sync(() => {
      database.prepare("UPDATE games SET day = ?").run(day);
    }),
  layer: Layer.mergeAll(
    D1.layer(Sqlite.statements(database)),
    D1Archive.layer((sql) =>
      Effect.sync(() => decodeRows(database.prepare(sql).all()))
    )
  ),
}));

StorageContract.verify("D1", open);

describe("the D1 store", () => {
  it.effect("stamps a new game with the current UTC day", () =>
    Effect.gen(function* stamp() {
      const database = yield* Sqlite.open;

      yield* Effect.gen(function* recordGame() {
        const history = yield* History.History;
        yield* history.record(StorageContract.snapshot(1, 1));
      }).pipe(Effect.provide(D1.layer(Sqlite.statements(database))));

      assert.deepStrictEqual(
        {
          ...database
            .prepare("SELECT day = CURRENT_DATE AS today FROM games")
            .get(),
        },
        { today: 1 }
      );
    })
  );
});
