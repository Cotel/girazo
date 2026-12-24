import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Api from "@girazo/api/worker";
import * as Alchemy from "alchemy";
import { AlchemyContext } from "alchemy/AlchemyContext";
import * as Command from "alchemy/Command";
import * as Namespace from "alchemy/Namespace";
import { cast, Effect } from "effect";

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
    const { hash, outdir } = yield* Command.Build("Build", {
      ...web,
      command: "bun run build",
      memo: {
        include: ["**/*", "../../packages/*/src/**", "../../favicon.svg"],
        lockfile: true,
      },
      outdir: "dist",
      // The published state already knows this build as `Web/Build`.
    }).pipe(Namespace.push("Web"));

    const girazo = yield* Cloudflare.Worker(
      "Web",
      {
        // The hash is only missing with `memo: false`.
        assets: { directory: outdir, hash: cast(hash.output) },
        compatibility: { date: "2026-11-24" },
        dev: { port: 1338, strictPort: true },
        logpush: false,
        main: `${import.meta.dirname}/apps/api/src/worker.ts`,
        // Fixed: if `.alchemy/` is lost, this finds the same site again instead
        // of creating another one at a new address.
        name: "girazo",
        observability: { enabled: false },
        workersDev: { enabled: true, previewsEnabled: false },
      },
      Api.serveApi
    );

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
