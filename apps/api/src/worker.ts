import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect } from "effect";

import * as Database from "./d1/database.ts";
import * as D1 from "./d1/layer.ts";
import * as Receive from "./receive.ts";

/** It has no address of its own: only a Worker given it can call it. */
export default class Api extends Cloudflare.Worker<Api>()(
  "Api",
  {
    compatibility: { date: "2026-11-24" },
    dev: { port: 1338 },
    logpush: false,
    main: import.meta.url,
    name: "girazo-api",
    observability: { enabled: false },
    workersDev: false,
  },
  Effect.gen(function* serveApi() {
    const games = yield* Database.Games;
    const client = yield* Cloudflare.D1.QueryDatabase(games);

    return { fetch: Effect.provide(Receive.receive, D1.layer(client)) };
  }).pipe(Effect.provide(Cloudflare.D1.QueryDatabaseBinding))
) {}
