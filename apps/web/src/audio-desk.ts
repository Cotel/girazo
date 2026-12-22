import { Effect } from "effect";

import * as AudioSettings from "./audio-settings.ts";
import { AudioStore } from "./audio-store.ts";

type Listener = (settings: AudioSettings.Settings) => void;

/**
 * El volumen de ahora. Un cambio se guarda en el mismo toque que lo hace, sin
 * pasar por una cola: así no se pierde aunque la página se recargue al momento.
 */
export const make = Effect.gen(function* makeAudioDesk() {
  const { load, store } = yield* AudioStore;

  const context = yield* Effect.context();
  const runSync = Effect.runSyncWith(context);

  let settings = yield* load;
  let listeners: readonly Listener[] = [];

  return {
    change: (change: AudioSettings.Change) => {
      settings = AudioSettings.apply(settings, change);
      runSync(store(settings));

      for (const listen of listeners) {
        listen(settings);
      }
    },
    current: () => settings,
    watch: (listen: Listener) => {
      listeners = [...listeners, listen];
      listen(settings);
    },
  };
});
