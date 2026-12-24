import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect } from "effect";

import * as Database from "./d1/database.ts";
import * as D1 from "./d1/layer.ts";
import * as Receive from "./receive.ts";

export const serveApi = Effect.gen(function* serveApi() {
  const games = yield* Database.Games;
  const client = yield* Cloudflare.D1.QueryDatabase(games);

  return { fetch: Effect.provide(Receive.receive, D1.layer(client)) };
}).pipe(Effect.provide(Cloudflare.D1.QueryDatabaseBinding));

// What runs in Cloudflare. `alchemy.run.ts` publishes it, with the web.
export default Cloudflare.Worker("Web", { main: import.meta.url }, serveApi);
