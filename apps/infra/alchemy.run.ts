import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Effect } from "effect";

const webRoot = `${import.meta.dirname}/../web`;

/** Solo ficheros estáticos: sin Worker propio, servidor ni base de datos. */
export default Alchemy.Stack(
  "Girazo",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* deployGirazo() {
    const site = yield* Cloudflare.Website.StaticSite("Web", {
      command: "bun run build",
      compatibility: { date: "2026-11-24" },
      cwd: webRoot,
      memo: {
        include: ["**/*", "../../packages/rules/src/**"],
        lockfile: true,
      },
      outdir: "dist",
    });

    return { url: site.url };
  })
);
