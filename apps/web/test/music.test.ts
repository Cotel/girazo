import { assert, describe, it } from "@effect/vitest";

import * as Music from "../src/sound/music.ts";

const LENGTH = 3240;

/** A wave that makes whole turns: its end joins its beginning. */
const wave = (turns: number, length: number) =>
  Float32Array.from({ length }, (_, index) =>
    Math.sin((2 * Math.PI * turns * index) / length)
  );

const furthest = (some: Float32Array, others: Float32Array) =>
  Math.max(
    ...some.map((sample, index) => Math.abs(sample - (others[index] ?? 0)))
  );

describe("music at half the samples", () => {
  it("sounds the same, also where the end joins the beginning", () => {
    const halved = Music.halve(wave(200, LENGTH));

    assert.isBelow(furthest(halved, wave(200, LENGTH / 2)), 0.001);
  });

  it("does not let highs that do not fit slip in as lows", () => {
    const halved = Music.halve(wave(1200, LENGTH));

    assert.isBelow(furthest(halved, new Float32Array(LENGTH / 2)), 0.001);
  });
});
