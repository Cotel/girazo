import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import * as SettingsDesk from "../src/settings-desk.ts";
import { SettingsStore } from "../src/settings-store.ts";
import * as Settings from "../src/settings.ts";

const { cases } = Settings.ChangeSchema;

const silence = cases.Silences.make({ isMuted: true, name: "effects" });

/** Lo que quedaría en el navegador. */
const makeShelf = () => {
  let stored = Settings.initial;

  return {
    layer: Layer.succeed(SettingsStore, {
      load: Effect.sync(() => stored),
      store: (settings) =>
        Effect.sync(() => {
          stored = settings;
        }),
    }),
    stored: () => stored,
  };
};

describe("los ajustes", () => {
  it.effect("al volver del cambio ya está guardado, sin esperar a nada", () => {
    const shelf = makeShelf();

    return Effect.gen(function* changeAndLeave() {
      const desk = yield* SettingsDesk.make;

      desk.change(silence);
      assert.isTrue(shelf.stored().effects.isMuted);

      const afterReload = yield* SettingsDesk.make;

      assert.isTrue(afterReload.current().effects.isMuted);
    }).pipe(Effect.provide(shelf.layer));
  });

  it.effect("avisa a quien pinta y suena, y le da lo que ya había", () => {
    const shelf = makeShelf();

    return Effect.gen(function* watchChanges() {
      const desk = yield* SettingsDesk.make;
      const seen: boolean[] = [];

      desk.watch(({ effects }) => {
        seen.push(effects.isMuted);
      });
      desk.change(silence);
      assert.deepStrictEqual(seen, [false, true]);
    }).pipe(Effect.provide(shelf.layer));
  });
});
