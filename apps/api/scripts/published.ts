import * as FileSystem from "node:fs";

import * as Credentials from "@distilled.cloud/cloudflare/Credentials";
import * as D1 from "@distilled.cloud/cloudflare/d1";
import { Array, Effect, Layer, pipe, Schema } from "effect";
import { FetchHttpClient } from "effect/http";

import * as D1Archive from "../src/d1/archive.ts";
import * as StorageError from "../src/storage-error.ts";

const state = ".alchemy/state/Girazo/prod/History.json";

const decodeState = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      attr: Schema.Struct({
        accountId: Schema.String,
        databaseId: Schema.String,
      }),
    })
  )
);

const decodeRows = Schema.decodeUnknownEffect(
  Schema.Array(D1Archive.RowSchema)
);

const whereItLives = Effect.try(() =>
  FileSystem.readFileSync(state, "utf-8")
).pipe(
  Effect.flatMap(decodeState),
  Effect.map(({ attr }) => attr)
);

/** The games of the published site. Reads `CLOUDFLARE_API_TOKEN`. */
export const layer = D1Archive.layer(
  Effect.fn("Published.query")(
    function* query(sql: string) {
      const { accountId, databaseId } = yield* whereItLives;

      const { result } = yield* D1.queryDatabase({
        accountId,
        databaseId,
        sql,
      });

      const rows = pipe(
        result,
        Array.flatMap(({ results }) => results ?? [])
      );

      return yield* decodeRows(rows);
    },
    Effect.provide(Layer.merge(Credentials.fromEnv(), FetchHttpClient.layer)),
    Effect.mapError(
      (cause) => new StorageError.StorageError({ cause, operation: "Read" })
    )
  )
);
