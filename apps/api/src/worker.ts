import { Effect } from "effect";

import * as Storage from "./d1/layer.ts";
import * as Receive from "./receive.ts";

export interface Env {
  readonly HISTORY: Storage.Binding;
}

export default {
  fetch: (request: Request, env: Env) =>
    Effect.runPromise(
      Effect.provide(Receive.receive(request), Storage.layer(env.HISTORY))
    ),
};
