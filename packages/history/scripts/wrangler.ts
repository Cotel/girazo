import * as ChildProcess from "node:child_process";

import { Effect, Schema } from "effect";

import * as D1Archive from "../src/d1/archive.ts";
import * as StorageError from "../src/storage-error.ts";

const decode = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Tuple([
      Schema.Struct({
        results: Schema.Array(D1Archive.RowSchema),
        success: Schema.Literal(true),
      }),
    ])
  )
);

const local = [
  "HISTORY",
  "--local",
  "--config",
  "packages/history/wrangler.jsonc",
];

const published = ["girazo-history", "--remote"];

const queryAt = (target: readonly string[]) =>
  Effect.fn("Wrangler.query")(
    function* query(sql: string) {
      const output = yield* Effect.try(() =>
        ChildProcess.execFileSync(
          "bunx",
          [
            "wrangler@4.176.0",
            "d1",
            "execute",
            ...target,
            "--json",
            "--command",
            sql,
          ],
          {
            encoding: "utf-8",
            env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
            maxBuffer: 4 * 1024 * 1024,
          }
        )
      );

      const [page] = yield* decode(output);

      return page.results;
    },
    Effect.mapError(
      (cause) => new StorageError.StorageError({ cause, operation: "Read" })
    )
  );

export const layerLocal = D1Archive.layer(queryAt(local));

export const layerPublished = D1Archive.layer(queryAt(published));
