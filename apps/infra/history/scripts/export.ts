import * as ChildProcess from "node:child_process";

import { Effect, Option, Schema } from "effect";

import * as Contract from "../contract.ts";
import * as Replay from "../replay.ts";

const remote = process.argv.includes("--remote");
const batch = 32;

const page = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Tuple([
      Schema.Struct({
        results: Schema.Array(
          Schema.Struct({
            rowid: Schema.Int,
            day: Schema.String,
            snapshot: Schema.String,
          })
        ),
        success: Schema.Literal(true),
      }),
    ])
  )
);

const read = (after: number) => {
  const sql = `SELECT rowid, day, snapshot FROM games WHERE rowid > ${after} ORDER BY rowid LIMIT ${batch}`;

  const target = remote
    ? ["girazo-history", "--remote"]
    : ["HISTORY", "--local", "--config", "apps/infra/history/wrangler.jsonc"];

  const output = ChildProcess.execFileSync(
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
  );

  return page(output)[0].results;
};

let after = 0;

while (true) {
  const rows = read(after);

  for (const row of rows) {
    after = row.rowid;
    const maybeSnapshot = Contract.decode(row.snapshot);

    if (Option.isNone(maybeSnapshot)) {
      process.stdout.write(
        `${JSON.stringify({ day: row.day, verification: "Invalid", reason: "MalformedSnapshot" })}\n`
      );
      continue;
    }

    const snapshot = maybeSnapshot.value;
    const outcome = Effect.runSync(Replay.verify(snapshot));
    process.stdout.write(
      `${JSON.stringify({ ...snapshot, day: row.day, ...outcome })}\n`
    );
  }

  if (rows.length < batch) {
    break;
  }
}
