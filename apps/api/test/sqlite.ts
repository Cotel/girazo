import * as FileSystem from "node:fs";
import * as Sqlite from "node:sqlite";

import { Effect } from "effect";

import type * as D1 from "../src/d1/layer.ts";

/** D1 is SQLite: the real migration and the real SQL run here, off the network. */
export const open = Effect.acquireRelease(
  Effect.sync(() => {
    const database = new Sqlite.DatabaseSync(":memory:");
    database.exec(
      FileSystem.readFileSync(
        new URL("../migrations/0001_games.sql", import.meta.url),
        "utf-8"
      )
    );

    return database;
  }),
  (database) =>
    Effect.sync(() => {
      database.close();
    })
);

export const client = (database: Sqlite.DatabaseSync): D1.Client => ({
  prepare: (sql) => ({
    bind: (...values) => ({
      run: () =>
        Promise.resolve().then(() => {
          database.prepare(sql).run(...values);

          return { success: true };
        }),
    }),
  }),
});
