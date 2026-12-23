import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Effect, Option } from "effect";

import * as History from "./history.ts";

const webRoot = `${import.meta.dirname}/../web`;

// Link previews need the absolute address of their image.
const maybeSiteUrl = Option.some("https://girazo.cotel.workers.dev");

export default Alchemy.Stack(
  "Girazo",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* deployGirazo() {
    const history = yield* History.install;

    const site = yield* Cloudflare.Website.StaticSite("Web", {
      // Alchemy runs this without a shell, so `env` sets the variable.
      command: Option.match(maybeSiteUrl, {
        onNone: () => "bun run build",
        onSome: (siteUrl) => `env SITE_URL=${siteUrl} bun run build`,
      }),
      compatibility: { date: "2026-11-24" },
      cwd: webRoot,
      env: history.env,
      logpush: history.logpush,
      main: history.main,
      memo: {
        include: [
          "**/*",
          "../../packages/rules/src/**",
          "../../favicon.svg",
          ...history.sources,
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
