import { Context, Effect, Layer, Schema } from "effect";

import * as Settings from "./settings.ts";

const KEY = "girazo:ajustes";

const StoredSchema = Schema.fromJsonString(Settings.SettingsSchema);

/** The sound and motion chosen in this browser, for good. */
export class SettingsStore extends Context.Service<
  SettingsStore,
  {
    readonly load: Effect.Effect<Settings.Settings>;
    readonly store: (settings: Settings.Settings) => Effect.Effect<void>;
  }
>()("girazo/SettingsStore") {}

// Like the game: if the browser refuses localStorage, it plays without saving.
export const layerLocalStorage = Layer.succeed(SettingsStore, {
  load: Effect.try({
    catch: () => null,
    try: () => localStorage.getItem(KEY),
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(StoredSchema)),
    Effect.orElseSucceed(() => Settings.initial)
  ),
  store: (settings) =>
    Schema.encodeEffect(StoredSchema)(settings).pipe(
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
