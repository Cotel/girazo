import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Api from "@girazo/api/worker";
import * as Web from "@girazo/web/site";
import * as Alchemy from "alchemy";
import { Effect, Option } from "effect";

export default Alchemy.Stack(
  "Girazo",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* deployGirazo() {
    const { files, maybeUrl } = yield* Web.site;

    // Cloudflare serves a path that is a file by itself; the API answers the rest.
    const girazo = yield* Api.worker({
      ...files,
      compatibility: { date: "2026-11-24" },
      dev: { port: 1338, strictPort: true },
      logpush: false,
      // Fixed: if `.alchemy/` is lost, this finds the same site again instead of
      // creating another one at a new address.
      name: "girazo",
      observability: { enabled: false },
      workersDev: { enabled: true, previewsEnabled: false },
    });

    return { url: Option.getOrElse(maybeUrl, () => girazo.url) };
  })
);
