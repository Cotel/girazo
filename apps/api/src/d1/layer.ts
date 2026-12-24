import type * as Cloudflare from "@cloudflare/workers-types";
import type * as Contract from "@girazo/history/contract";
import { Effect, Layer } from "effect";

import * as History from "../history.ts";
import * as StorageError from "../storage-error.ts";

export type Binding = Cloudflare.D1Database;

/** The part of a D1 database this layer uses, which SQLite can stand in for. */
export interface Statements {
  readonly prepare: (sql: string) => {
    readonly bind: (...values: readonly (number | string)[]) => {
      readonly run: () => Promise<Pick<Cloudflare.D1Response, "success">>;
    };
  };
}

const upsert = `INSERT INTO games (id, revision, snapshot) VALUES (?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, snapshot = excluded.snapshot
  WHERE excluded.revision > games.revision`;

export const layer = (database: Statements) =>
  Layer.succeed(History.History, {
    record: Effect.fn("History.record")(function* record(
      snapshot: Contract.Snapshot
    ) {
      yield* Effect.tryPromise({
        catch: (cause) =>
          new StorageError.StorageError({ cause, operation: "Record" }),
        try: () =>
          database
            .prepare(upsert)
            .bind(snapshot.id, snapshot.revision, JSON.stringify(snapshot))
            .run(),
      });
    }),
  });
