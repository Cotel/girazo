import { Context, Effect, Layer, Schema } from "effect";

import * as AudioSettings from "./audio-settings.ts";

const KEY = "girazo:sonido";

const StoredSchema = Schema.fromJsonString(AudioSettings.SettingsSchema);

/** Los volúmenes elegidos en este navegador, para todas las partidas. */
export class AudioStore extends Context.Service<
  AudioStore,
  {
    readonly load: Effect.Effect<AudioSettings.Settings>;
    readonly store: (settings: AudioSettings.Settings) => Effect.Effect<void>;
  }
>()("girazo/AudioStore") {}

// Como la partida: si el navegador niega localStorage, se juega sin guardar.
export const layerLocalStorage = Layer.succeed(AudioStore, {
  load: Effect.try({
    catch: () => null,
    try: () => localStorage.getItem(KEY),
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(StoredSchema)),
    Effect.orElseSucceed(() => AudioSettings.initial)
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
