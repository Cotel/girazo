import * as Cloudflare from "@alchemy.run/cloudflare";
import Web, { Assets } from "@girazo/api/worker";
import * as Alchemy from "alchemy";
import { AlchemyContext } from "alchemy/AlchemyContext";
import * as Command from "alchemy/Command";
import * as Namespace from "alchemy/Namespace";
import { cast, Effect, Option } from "effect";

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

    const girazo = yield* Web.pipe(
      Effect.provideService(
        Assets,
        Option.some({
          directory: outdir,
          // The hash is only missing with `memo: false`.
          hash: cast<typeof hash.output, Alchemy.Output<string>>(hash.output),
        })
      )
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
