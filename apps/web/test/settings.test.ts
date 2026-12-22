import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import * as Settings from "../src/settings.ts";

const { cases } = Settings.ChangeSchema;

const { apply, gainOf, initial, isSilent } = Settings;

describe("the volume", () => {
  it("muting the effects leaves the music alone", () => {
    const quiet = apply(
      initial,
      cases.Silences.make({ isMuted: true, name: "effects" })
    );

    assert.isTrue(isSilent(quiet.effects));
    assert.deepStrictEqual(quiet.music, initial.music);
  });

  it("unmuting brings back the previous volume", () => {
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

  it("moving the volume unmutes", () => {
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

  it("sounds as measured by default, and is silent at zero", () => {
    assert.strictEqual(gainOf(initial.effects), 1);
    assert.isTrue(isSilent({ isMuted: false, volume: 0 }));
  });

  it("rejects an impossible saved volume", () => {
    assert.isFalse(
      Schema.is(Settings.SettingsSchema)({
        ...initial,
        music: { isMuted: false, volume: 400 },
      })
    );
  });
});
