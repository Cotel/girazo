import { Effect } from "effect";
import { HttpEffect } from "effect/http";

import * as D1 from "./d1/layer.ts";
import * as Receive from "./receive.ts";

/** What `alchemy.run.ts` binds to this Worker, by name. */
interface Env {
  readonly HISTORY: D1.Client;
}

export default {
  fetch: (request: Request, env: Env) => {
    const api = Effect.provide(Receive.receive, D1.layer(env.HISTORY));

    return HttpEffect.toWebHandler(api)(request);
  },
};
