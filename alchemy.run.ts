import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as Api from "@girazo/api/worker";
import * as Alchemy from "alchemy";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Effect, Option } from "effect";

const api = `${import.meta.dirname}/apps/api`;
const web = `${import.meta.dirname}/apps/web`;

// Link previews need the absolute address of their image.
const maybeSiteUrl = Option.some("https://girazo.cotel.workers.dev");

type Bindings = Record<keyof Api.Env, Cloudflare.D1.Database>;

export default Alchemy.Stack(
  "Girazo",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* deployGirazo() {
    const games = yield* Cloudflare.D1.Database("History", {
      migrations: `${api}/migrations`,
      name: "girazo-history",
    }).pipe(RemovalPolicy.retain());

    const bindings: Bindings = { HISTORY: games };

    // One Worker serves both: the files of the web, and the API for the rest.
    const site = yield* Cloudflare.Website.StaticSite("Web", {
      // Alchemy runs this without a shell, so `env` sets the variable.
      command: Option.match(maybeSiteUrl, {
        onNone: () => "bun run build",
        onSome: (siteUrl) => `env SITE_URL=${siteUrl} bun run build`,
      }),
      compatibility: { date: "2026-11-24" },
      cwd: web,
      // The build reads these too.
      env: { ...bindings, GIRAZO_RECORD_GAMES: "true" },
      logpush: false,
      main: `${api}/src/worker.ts`,
      memo: {
        include: [
          "**/*",
          "../../packages/history/src/**",
          "../../packages/rules/src/**",
          "../../favicon.svg",
        ],
        lockfile: true,
      },
      // Fixed: if `.alchemy/` is lost, this finds the same site again instead of
      // creating another one at a new address.
      name: "girazo",
      observability: { enabled: false },
      outdir: "dist",
      workersDev: { enabled: true, previewsEnabled: false },
    });

    return { url: site.url };
  })
);
