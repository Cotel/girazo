import { Context, Effect, Layer, Schema } from "effect";

import * as Settings from "./settings.ts";

const KEY = "girazo:ajustes";

const StoredSchema = Schema.fromJsonString(Settings.SettingsSchema);

/** El sonido y el movimiento elegidos en este navegador, para siempre. */
export class SettingsStore extends Context.Service<
  SettingsStore,
  {
    readonly load: Effect.Effect<Settings.Settings>;
    readonly store: (settings: Settings.Settings) => Effect.Effect<void>;
  }
>()("girazo/SettingsStore") {}

// Como la partida: si el navegador niega localStorage, se juega sin guardar.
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
