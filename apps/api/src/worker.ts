import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect } from "effect";

import * as Database from "./d1/database.ts";
import * as D1 from "./d1/layer.ts";
import * as Files from "./files.ts";
import * as Receive from "./receive.ts";

/** Cloudflare serves a path that is a file by itself; this code answers the rest. */
export class Girazo extends Cloudflare.Worker<Girazo>()(
  "Web",
  Effect.map(Files.Files, (files) => ({
    ...files,
    compatibility: { date: "2026-11-24" },
    dev: { port: 1338, strictPort: true },
    logpush: false,
    main: import.meta.url,
    // Fixed: if `.alchemy/` is lost, this finds the same site again instead of
    // creating another one at a new address.
    name: "girazo",
    observability: { enabled: false },
    workersDev: { enabled: true, previewsEnabled: false },
  })),
  Effect.gen(function* serveGirazo() {
    const games = yield* Database.Games;
    const client = yield* Cloudflare.D1.QueryDatabase(games);

    return { fetch: Effect.provide(Receive.receive, D1.layer(client)) };
  }).pipe(Effect.provide(Cloudflare.D1.QueryDatabaseBinding))
) {}

// Alchemy runs this export inside the Worker and reads the settings again
// there, where nobody gives files.
export default Effect.provide(Girazo, Files.none);
