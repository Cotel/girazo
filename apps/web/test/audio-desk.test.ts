import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import * as AudioDesk from "../src/audio-desk.ts";
import * as AudioSettings from "../src/audio-settings.ts";
import { AudioStore } from "../src/audio-store.ts";

const { cases } = AudioSettings.ChangeSchema;

const silence = cases.Silences.make({ isMuted: true, name: "effects" });

/** Lo que quedaría en el navegador. */
const makeShelf = () => {
  let stored = AudioSettings.initial;

  return {
    layer: Layer.succeed(AudioStore, {
      load: Effect.sync(() => stored),
      store: (settings) =>
        Effect.sync(() => {
          stored = settings;
        }),
    }),
    stored: () => stored,
  };
};

describe("el mando del sonido", () => {
  it.effect("al volver del cambio ya está guardado, sin esperar a nada", () => {
    const shelf = makeShelf();

    return Effect.gen(function* changeAndLeave() {
      const desk = yield* AudioDesk.make;

      desk.change(silence);
      assert.isTrue(shelf.stored().effects.isMuted);

      const afterReload = yield* AudioDesk.make;

      assert.isTrue(afterReload.current().effects.isMuted);
    }).pipe(Effect.provide(shelf.layer));
  });

  it.effect("avisa a quien pinta y suena, y le da lo que ya había", () => {
    const shelf = makeShelf();

    return Effect.gen(function* watchChanges() {
      const desk = yield* AudioDesk.make;
      const seen: boolean[] = [];

      desk.watch(({ effects }) => {
        seen.push(effects.isMuted);
      });
      desk.change(silence);
      assert.deepStrictEqual(seen, [false, true]);
    }).pipe(Effect.provide(shelf.layer));
  });
});
