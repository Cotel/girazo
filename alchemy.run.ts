import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Files from "@girazo/api/files";
import * as Worker from "@girazo/api/worker";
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

    const girazo = yield* Worker.Girazo.pipe(
      Effect.provideService(Files.Files, files)
    );

    return { url: Option.getOrElse(maybeUrl, () => girazo.url) };
  })
);
