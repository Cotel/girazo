import { Context, Effect, Layer, Schema } from "effect";
import type { Option } from "effect";

import * as Session from "./session.ts";

// Not the name the one-round demos used: opened as files they share this
// storage, and their games do not follow these rules.
const KEY = "girazo:partida";

const StoredSchema = Schema.fromJsonString(Session.SaveSchema);

export class SaveStore extends Context.Service<
  SaveStore,
  {
    readonly load: Effect.Effect<Option.Option<Session.Save>>;
    readonly store: (save: Session.Save) => Effect.Effect<void>;
  }
>()("girazo/SaveStore") {}

// A browser can refuse localStorage (private window, local file): the game
// still plays, without saving.
export const layerLocalStorage = Layer.succeed(SaveStore, {
  load: Effect.try({
    catch: () => null,
    try: () => localStorage.getItem(KEY),
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(StoredSchema)),
    Effect.option
  ),
  store: (save) =>
    Schema.encodeEffect(StoredSchema)(save).pipe(
      Effect.flatMap((text) =>
        Effect.try({
          catch: () => null,
          try: () => {
            localStorage.setItem(KEY, text);
          },
        })
      ),
      Effect.ignore
    ),
});
