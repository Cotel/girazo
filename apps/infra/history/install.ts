import * as Cloudflare from "@alchemy.run/cloudflare";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Effect } from "effect";

export const install = Effect.gen(function* installHistory() {
  const database = yield* Cloudflare.D1.Database("History", {
    migrations: `${import.meta.dirname}/migrations`,
    name: "girazo-history",
  }).pipe(RemovalPolicy.retain());

  return {
    env: { GIRAZO_OBSERVER: "../infra/history/browser.ts", HISTORY: database },
    logpush: false,
    main: `${import.meta.dirname}/worker.ts`,
  };
});
