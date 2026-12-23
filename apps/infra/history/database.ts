import type * as Cloudflare from "@cloudflare/workers-types";
import { Context, Effect, Layer } from "effect";

import type * as Contract from "./contract.ts";

export const upsert = `INSERT INTO games (id, revision, snapshot) VALUES (?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, snapshot = excluded.snapshot
  WHERE excluded.revision > games.revision`;

export class History extends Context.Service<
  History,
  {
    readonly record: (
      snapshot: Contract.Snapshot
    ) => Effect.Effect<void, Error>;
  }
>()("girazo/History") {}

export const layerD1 = (database: Cloudflare.D1Database) =>
  Layer.succeed(History, {
    record: Effect.fn("History.record")(function* record(
      snapshot: Contract.Snapshot
    ) {
      yield* Effect.tryPromise(() =>
        database
          .prepare(upsert)
          .bind(snapshot.id, snapshot.revision, JSON.stringify(snapshot))
          .run()
      );
    }),
  });
