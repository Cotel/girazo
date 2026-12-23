import type * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect } from "effect";

import * as Storage from "./d1/resource.ts";
import type * as Worker from "./worker.ts";

/** What the site's Worker gains. Its paths start at `apps/web`, except `main`. */
export const install = Effect.gen(function* installHistory() {
  const database = yield* Storage.resource;

  return {
    env: {
      // Relative: Cloudflare keeps this value, and it would show a local path.
      GIRAZO_OBSERVER: "../../packages/history/src/browser.ts",
      HISTORY: database,
    } satisfies Record<
      keyof Worker.Env | "GIRAZO_OBSERVER",
      string | Cloudflare.D1.Database
    >,
    logpush: false,
    main: `${import.meta.dirname}/worker.ts`,
    sources: ["../../packages/history/src/**"],
  };
});
