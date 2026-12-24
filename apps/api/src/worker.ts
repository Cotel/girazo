import * as Cloudflare from "@alchemy.run/cloudflare";
import type { InputProps } from "alchemy/Input";
import { Effect } from "effect";

import * as Database from "./d1/database.ts";
import * as D1 from "./d1/layer.ts";
import * as Receive from "./receive.ts";

type Settings = InputProps<Omit<Cloudflare.WorkerProps, "main">>;

const serveApi = Effect.gen(function* serveApi() {
  const games = yield* Database.Games;
  const client = yield* Cloudflare.D1.QueryDatabase(games);

  return { fetch: Effect.provide(Receive.receive, D1.layer(client)) };
}).pipe(Effect.provide(Cloudflare.D1.QueryDatabaseBinding));

export const worker = (settings: Settings) =>
  Cloudflare.Worker("Web", { ...settings, main: import.meta.url }, serveApi);

// Alchemy runs this export inside the Worker, where the settings do nothing.
export default worker({});
