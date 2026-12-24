import Path from "node:path";

import type * as Cloudflare from "@alchemy.run/cloudflare";
import type * as Browser from "@girazo/history/browser";
import * as Database from "@girazo/history/database";
import type * as Worker from "@girazo/history/worker";
import type * as Observer from "@girazo/web/observer";
import { Effect } from "effect";

// Read from here and from `apps/web`, where the site builds: both are as deep.
const source = "../../packages/history/src";

type Bindings = Record<keyof Worker.Env, Cloudflare.D1.Database>;

/** The only file that joins the package to the site. Without it: `./history-off.ts`. */
export const install = Effect.gen(function* installHistory() {
  const database = yield* Database.resource;

  const bindings: Bindings = { HISTORY: database };

  return {
    env: {
      ...bindings,
      // Relative: Cloudflare keeps this value, and it would show a local path.
      GIRAZO_OBSERVER: `${source}/browser.ts`,
    },
    logpush: false,
    main: Path.resolve(import.meta.dirname, source, "worker.ts"),
    sources: [`${source}/**`],
  };
});

type Fits<Slot, _Part extends Slot> = true;

/** The web build swaps one for the other by path, where no compiler looks. */
export type ObserverFits = Fits<
  typeof Observer.connect,
  typeof Browser.connect
>;
