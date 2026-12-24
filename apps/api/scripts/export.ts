import * as Contract from "@girazo/history/contract";
import * as Replay from "@girazo/history/replay";
import type * as Report from "@girazo/history/report";
import { Effect, Option, Stream } from "effect";

import * as Archive from "../src/archive.ts";
import * as Local from "./local.ts";
import * as Published from "./published.ts";

const rowOf = Effect.fnUntraced(function* rowOf({
  day,
  snapshot,
}: Archive.StoredGame) {
  const maybeSnapshot = Contract.decode(snapshot);

  if (Option.isNone(maybeSnapshot)) {
    return {
      day,
      verification: "Invalid",
      reason: "MalformedSnapshot",
    } satisfies Report.Row;
  }

  const outcome = yield* Replay.verify(maybeSnapshot.value);

  return { ...maybeSnapshot.value, day, ...outcome };
});

const program = Effect.gen(function* exportGames() {
  const { games } = yield* Archive.Archive;

  yield* games.pipe(
    Stream.mapEffect(rowOf),
    Stream.runForEach((row) =>
      Effect.sync(() => {
        process.stdout.write(`${JSON.stringify(row)}\n`);
      })
    )
  );
});

await Effect.runPromise(
  Effect.provide(
    program,
    process.argv.includes("--remote") ? Published.layer : Local.layer
  )
);
