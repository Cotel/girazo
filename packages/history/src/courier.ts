import { Context } from "effect";
import type { Effect, Option } from "effect";

import type * as Contract from "./contract.ts";

export class Courier extends Context.Service<
  Courier,
  {
    /** Gives back the HTTP status, if there was an answer. */
    readonly send: (
      snapshot: Contract.Snapshot
    ) => Effect.Effect<Option.Option<number>>;
  }
>()("girazo/Courier") {}
