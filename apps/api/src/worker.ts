import * as Cloudflare from "@alchemy.run/cloudflare";
import type { InputProps } from "alchemy/Input";
import { Context, Effect, Option } from "effect";

import * as Database from "./d1/database.ts";
import * as D1 from "./d1/layer.ts";
import * as Receive from "./receive.ts";

/**
 * The compiled web, which `alchemy.run.ts` hands over when publishing. Empty by
 * default because this file also runs inside Cloudflare, where nobody builds it.
 */
export const Assets = Context.Reference<
  Option.Option<InputProps<Cloudflare.AssetsWithHash>>
>("@girazo/api/Assets", { defaultValue: Option.none });

export default Cloudflare.Worker(
  "Web",
  Effect.map(Assets, (maybeAssets) => ({
    assets: Option.getOrUndefined(maybeAssets),
    compatibility: { date: "2026-11-24" },
    dev: { port: 1338, strictPort: true },
    logpush: false,
    main: import.meta.url,
    // Fixed: if `.alchemy/` is lost, this finds the same site again instead
    // of creating another one at a new address.
    name: "girazo",
    observability: { enabled: false },
    workersDev: { enabled: true, previewsEnabled: false },
  })),
  Effect.gen(function* serveApi() {
    const games = yield* Database.Games;
    const client = yield* Cloudflare.D1.QueryDatabase(games);

    return { fetch: Effect.provide(Receive.receive, D1.layer(client)) };
  }).pipe(Effect.provide(Cloudflare.D1.QueryDatabaseBinding))
);
