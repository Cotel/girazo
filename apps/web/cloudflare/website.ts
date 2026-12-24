import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as Rpc from "alchemy/Rpc";

/** What the web needs from the rest: `alchemy.run.ts` gives it. */
interface Parts {
  /** Answers every path that is not a file of the web. */
  readonly API: Cloudflare.Worker & Rpc.Rpc<object>;
}

export const website = (parts: Parts) =>
  Cloudflare.Website.Vite("Web", {
    compatibility: { date: "2026-11-24" },
    dev: { port: 1337 },
    env: {
      ...parts,
      VITE_RECORD_GAMES: "true",
      // Link previews need the absolute address of their image.
      VITE_SITE_URL: "https://girazo.cotel.workers.dev",
    },
    logpush: false,
    main: "cloudflare/worker.ts",
    // Fixed: if `.alchemy/` is lost, this finds the same site again instead of
    // creating another one at a new address.
    name: "girazo",
    observability: { enabled: false },
    rootDir: `${import.meta.dirname}/..`,
    workersDev: { enabled: true, previewsEnabled: false },
  });

export type Env = Cloudflare.InferEnv<ReturnType<typeof website>>;
