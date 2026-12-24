import type * as Contract from "@girazo/history/contract";
import { Effect, Layer } from "effect";

import * as History from "../history.ts";
import * as StorageError from "../storage-error.ts";

/** The part of D1 this layer uses, which SQLite can stand in for. */
export interface Client {
  readonly prepare: (sql: string) => {
    readonly bind: (...values: readonly (number | string)[]) => {
      readonly run: () => Promise<{ readonly success: boolean }>;
    };
  };
}

const upsert = `INSERT INTO games (id, revision, snapshot) VALUES (?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, snapshot = excluded.snapshot
  WHERE excluded.revision > games.revision`;

export const layer = (client: Client) =>
  Layer.succeed(History.History, {
    record: Effect.fn("History.record")(function* record(
      snapshot: Contract.Snapshot
    ) {
      yield* Effect.tryPromise({
        catch: (cause) =>
          new StorageError.StorageError({ cause, operation: "Record" }),
        try: () =>
          client
            .prepare(upsert)
            .bind(snapshot.id, snapshot.revision, JSON.stringify(snapshot))
            .run(),
      });
    }),
  });
