import { assert, describe, it } from "@effect/vitest";

import * as Music from "../src/sound/music.ts";

const LENGTH = 3240;

/** Una onda que da vueltas enteras: su final enlaza con su principio. */
const wave = (turns: number, length: number) =>
  Float32Array.from({ length }, (_, index) =>
    Math.sin((2 * Math.PI * turns * index) / length)
  );

const furthest = (some: Float32Array, others: Float32Array) =>
  Math.max(
    ...some.map((sample, index) => Math.abs(sample - (others[index] ?? 0)))
  );

describe("la música a la mitad de muestras", () => {
  it("suena igual, también donde el final enlaza con el principio", () => {
    const halved = Music.halve(wave(200, LENGTH));

    assert.isBelow(furthest(halved, wave(200, LENGTH / 2)), 0.001);
  });

  it("no deja que los agudos que no caben se cuelen como graves", () => {
    const halved = Music.halve(wave(1200, LENGTH));

    assert.isBelow(furthest(halved, new Float32Array(LENGTH / 2)), 0.001);
  });
});
