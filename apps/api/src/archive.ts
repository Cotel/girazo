import { Context } from "effect";
import type { Stream } from "effect";

import type * as StorageError from "./storage-error.ts";

export interface StoredGame {
  readonly day: string;
  /** As it was stored: an old or broken row must not stop the others. */
  readonly snapshot: string;
}

/** Apart from `History`, so the public Worker has no way to read a game. */
export class Archive extends Context.Service<
  Archive,
  { readonly games: Stream.Stream<StoredGame, StorageError.StorageError> }
>()("girazo/Archive") {}
