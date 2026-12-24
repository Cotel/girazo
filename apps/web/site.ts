import { AlchemyContext } from "alchemy/AlchemyContext";
import * as Command from "alchemy/Command";
import * as Namespace from "alchemy/Namespace";
import { Effect, Option } from "effect";

const web = {
  cwd: import.meta.dirname,
  env: {
    VITE_RECORD_GAMES: "true",
    // Link previews need the absolute address of their image.
    VITE_SITE_URL: "https://girazo.cotel.workers.dev",
  },
};

const compiled = Command.Build("Build", {
  ...web,
  command: "bun run build",
  memo: {
    include: ["**/*", "../../packages/*/src/**", "../../favicon.svg"],
    lockfile: true,
  },
  outdir: "dist",
}).pipe(
  // The published state already knows this build as `Web/Build`.
  Namespace.push("Web"),
  Effect.map(({ hash, outdir }) => ({
    files: { assets: { directory: outdir, hash: hash.output } },
    maybeUrl: Option.none(),
  }))
);

const live = Command.Dev("Vite", {
  ...web,
  command: "bun run dev",
  port: 1337,
}).pipe(Effect.map(({ url }) => ({ files: {}, maybeUrl: Option.some(url) })));

export const site = Effect.gen(function* serveOrCompile() {
  const { dev } = yield* AlchemyContext;

  return yield* dev ? live : compiled;
});
