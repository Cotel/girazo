import * as FileSystem from "node:fs";
import * as Sqlite from "node:sqlite";

import { Array, Effect, Schema } from "effect";

import * as D1Archive from "../src/d1/archive.ts";
import * as StorageError from "../src/storage-error.ts";

// `alchemy dev` keeps each database in a SQLite file named by its hash, next to
// an index of its own.
const folder = ".alchemy/local/d1/cloudflare-runtime-D1DatabaseObject";

const decodeRows = Schema.decodeUnknownSync(Schema.Array(D1Archive.RowSchema));

const read = (sql: string) => {
  const [file, ...others] = Array.filter(
    FileSystem.readdirSync(folder),
    (name) => name.endsWith(".sqlite") && name !== "metadata.sqlite"
  );

  if (file === undefined || Array.isReadonlyArrayNonEmpty(others)) {
    throw new Error(`Expected one local database in ${folder}`);
  }

  const database = new Sqlite.DatabaseSync(`${folder}/${file}`, {
    readOnly: true,
  });

  try {
    return decodeRows(database.prepare(sql).all());
  } finally {
    database.close();
  }
};

/** The games of `bun run preview`, on this computer. */
export const layer = D1Archive.layer((sql) =>
  Effect.try({
    catch: (cause) =>
      new StorageError.StorageError({ cause, operation: "Read" }),
    try: () => read(sql),
  })
);
