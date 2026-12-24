import * as Cloudflare from "@alchemy.run/cloudflare";
import Api from "@girazo/api/worker";
import * as Website from "@girazo/web/website";
import * as Alchemy from "alchemy";
import { Effect } from "effect";

export default Alchemy.Stack(
  "Girazo",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* deployGirazo() {
    const api = yield* Api;
    const website = yield* Website.website({ API: api });

    return { url: website.url };
  })
);
