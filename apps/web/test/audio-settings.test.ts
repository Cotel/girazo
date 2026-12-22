import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import * as AudioSettings from "../src/audio-settings.ts";

const { cases } = AudioSettings.ChangeSchema;

const { apply, gainOf, initial, isSilent } = AudioSettings;

describe("el volumen", () => {
  it("silenciar los efectos no toca la música", () => {
    const quiet = apply(
      initial,
      cases.Silences.make({ isMuted: true, name: "effects" })
    );

    assert.isTrue(isSilent(quiet.effects));
    assert.deepStrictEqual(quiet.music, initial.music);
  });

  it("al quitar el silencio vuelve el volumen de antes", () => {
    const low = apply(
      initial,
      cases.SetsVolume.make({ name: "music", volume: 25 })
    );

    const quiet = apply(
      low,
      cases.Silences.make({ isMuted: true, name: "music" })
    );

    const back = apply(
      quiet,
      cases.Silences.make({ isMuted: false, name: "music" })
    );

    assert.deepStrictEqual(back, low);
  });

  it("mover el volumen quita el silencio", () => {
    const quiet = apply(
      initial,
      cases.Silences.make({ isMuted: true, name: "effects" })
    );

    const moved = apply(
      quiet,
      cases.SetsVolume.make({ name: "effects", volume: 40 })
    );

    assert.isFalse(moved.effects.isMuted);
  });

  it("de fábrica suena como se ha medido, y a cero no suena", () => {
    assert.strictEqual(gainOf(initial.effects), 1);
    assert.isTrue(isSilent({ isMuted: false, volume: 0 }));
  });

  it("un volumen guardado imposible no vale", () => {
    assert.isFalse(
      Schema.is(AudioSettings.SettingsSchema)({
        ...initial,
        music: { isMuted: false, volume: 400 },
      })
    );
  });
});
