import { Effect } from "effect";

import { SettingsStore } from "./settings-store.ts";
import * as Settings from "./settings.ts";

type Listener = (settings: Settings.Settings) => void;

/**
 * Los ajustes de ahora. Un cambio se guarda en el mismo toque que lo hace, sin
 * pasar por una cola: así no se pierde aunque la página se recargue al momento.
 */
export const make = Effect.gen(function* makeSettingsDesk() {
  const { load, store } = yield* SettingsStore;

  const context = yield* Effect.context();
  const runSync = Effect.runSyncWith(context);

  let settings = yield* load;
  let listeners: readonly Listener[] = [];

  return {
    change: (change: Settings.Change) => {
      settings = Settings.apply(settings, change);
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
