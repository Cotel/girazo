import type * as Contract from "@girazo/history/contract";
import { Context } from "effect";
import type { Effect } from "effect";

import type * as StorageError from "./storage-error.ts";

export class History extends Context.Service<
  History,
  {
    /**
     * Snapshots of a game arrive late, twice or out of order. The store keeps
     * the highest revision, the first of two equal ones, and the UTC day it
     * first heard of the game. `test/storage-contract.ts` checks it.
     */
    readonly record: (
      snapshot: Contract.Snapshot
    ) => Effect.Effect<void, StorageError.StorageError>;
  }
>()("girazo/History") {}
