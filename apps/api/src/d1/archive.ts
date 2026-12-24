import { Array, Effect, Layer, Option, Schema, Stream } from "effect";

import * as Archive from "../archive.ts";
import type * as StorageError from "../storage-error.ts";

export const RowSchema = Schema.Struct({
  rowid: Schema.Int,
  day: Schema.String,
  snapshot: Schema.String,
});

export type Row = typeof RowSchema.Type;

const batch = 32;

/** D1 is read from outside the Worker, so whoever runs the SQL is passed in. */
export const layer = (
  query: (
    sql: string
  ) => Effect.Effect<readonly Row[], StorageError.StorageError>
) =>
  Layer.succeed(Archive.Archive, {
    games: Stream.paginate(
      0,
      Effect.fnUntraced(function* readPage(after: number) {
        const rows = yield* query(
          `SELECT rowid, day, snapshot FROM games WHERE rowid > ${after} ORDER BY rowid LIMIT ${batch}`
        );

        const maybeNext =
          rows.length < batch
            ? Option.none<number>()
            : Option.map(Array.last(rows), (row) => row.rowid);

        const games = Array.map(rows, ({ day, snapshot }) => ({
          day,
          snapshot,
        }));

        return [games, maybeNext] as const;
      })
    ),
  });
