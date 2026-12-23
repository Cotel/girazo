import * as FileSystem from "node:fs";
import * as Sqlite from "node:sqlite";

import { assert, describe, it } from "@effect/vitest";

import * as Database from "../database.ts";

describe("history migration", () => {
  it("keeps one game on retries, ties and out-of-order delivery", () => {
    const db = new Sqlite.DatabaseSync(":memory:");

    try {
      db.exec(
        FileSystem.readFileSync(
          new URL("../migrations/0001_games.sql", import.meta.url),
          "utf-8"
        )
      );
      const write = db.prepare(Database.upsert);
      write.run("game", 1, "before");
      assert.strictEqual(
        db.prepare("SELECT day = CURRENT_DATE AS today FROM games").get()
          ?.today,
        1
      );
      db.exec("UPDATE games SET day = '2025-01-01'");
      write.run("game", 2, "undo");
      write.run("game", 2, "undo");
      write.run("game", 2, "other tab");
      write.run("game", 1, "late");

      const rows = db.prepare("SELECT snapshot, day FROM games").all();
      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0]?.day, "2025-01-01");
      assert.strictEqual(rows[0]?.snapshot, "undo");
    } finally {
      db.close();
    }
  });
});
