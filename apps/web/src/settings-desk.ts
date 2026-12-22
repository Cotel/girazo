import { Effect } from "effect";

import { SettingsStore } from "./settings-store.ts";
import * as Settings from "./settings.ts";

type Listener = (settings: Settings.Settings) => void;

/**
 * The current settings. A change is saved in the same tap that makes it,
 * without going through a queue, so it is not lost even if the page reloads at
 * once.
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
