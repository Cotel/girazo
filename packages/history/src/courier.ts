import { Context } from "effect";
import type { Effect, Option } from "effect";

import type * as Contract from "./contract.ts";

/** Takes one game to the server. */
export class Courier extends Context.Service<
  Courier,
  {
    /** The HTTP status of the answer, if there was one. */
    readonly send: (
      snapshot: Contract.Snapshot
    ) => Effect.Effect<Option.Option<number>>;
  }
>()("girazo/Courier") {}
