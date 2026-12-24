import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Database from "@girazo/api/database";
import * as Alchemy from "alchemy";
import { AlchemyContext } from "alchemy/AlchemyContext";
import * as Command from "alchemy/Command";
import { Effect } from "effect";

const web = {
  cwd: `${import.meta.dirname}/apps/web`,
  env: {
    VITE_RECORD_GAMES: "true",
    // Link previews need the absolute address of their image.
    VITE_SITE_URL: "https://girazo.cotel.workers.dev",
  },
};

export default Alchemy.Stack(
  "Girazo",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* deployGirazo() {
    const games = yield* Database.Games;

    const girazo = yield* Cloudflare.Website.StaticSite("Web", {
      command: "bun run build",
      compatibility: { date: "2026-11-24" },
      cwd: web.cwd,
      dev: { port: 1338, strictPort: true },
      env: { ...web.env, HISTORY: games },
      logpush: false,
      main: `${import.meta.dirname}/apps/api/src/worker.ts`,
      memo: {
        include: ["**/*", "../../packages/*/src/**", "../../favicon.svg"],
        lockfile: true,
      },
      // Fixed: if `.alchemy/` is lost, this finds the same site again instead of
      // creating another one at a new address.
      name: "girazo",
      observability: { enabled: false },
      outdir: "dist",
      workersDev: { enabled: true, previewsEnabled: false },
    });

    const { dev } = yield* AlchemyContext;

    if (!dev) {
      return { url: girazo.url };
    }

    const vite = yield* Command.Dev("Vite", {
      ...web,
      command: "bun run dev",
      port: 1337,
    });

    return { url: vite.url };
  })
);
