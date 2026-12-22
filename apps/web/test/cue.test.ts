import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import * as Beats from "../src/beats.ts";
import * as Cue from "../src/sound/cue.ts";
import * as Meter from "../src/sound/meter.ts";
import * as Synth from "../src/sound/synth.ts";

const { Cued } = Cue;

const verdicts = ["Loses", "PassesRound", "Wins"];

const heard = Array.map(Cue.all, (cue) => {
  const samples = Cue.render(cue);

  return {
    cue,
    loudness: Meter.loudness(samples),
    name: Cue.nameOf(cue),
    samples,
  };
});

/** Lo que dura hasta quedar 45 dB por debajo de su pico. */
const audible = (samples: Float32Array) => {
  const floor = Meter.amplitude(Meter.peak(samples) - 45);

  return (
    samples.findLastIndex((sample) => Math.abs(sample) > floor) / Synth.RATE
  );
};

/** Suma sonidos como lo haría el navegador, antes del limitador. */
const together = (notes: readonly (readonly [at: number, cue: Cue.Cue])[]) => {
  const out = new Float32Array(Synth.RATE * 12);

  for (const [at, cue] of notes) {
    const start = Math.round(at * Synth.RATE);

    for (const [index, sample] of Cue.render(cue).entries()) {
      out[start + index] = (out[start + index] ?? 0) + sample;
    }
  }

  return out;
};

describe("los sonidos", () => {
  it("no saturan ni acaban con un clic", () => {
    for (const { name, samples } of heard) {
      assert.isBelow(Meter.peak(samples), -9, name);
      assert.isBelow(Math.abs(samples.at(-1) ?? 1), 0.0005, name);
      assert.isTrue(samples.every(Number.isFinite), name);
    }
  });

  it("los que se repiten son suaves y cortos", () => {
    for (const { cue, loudness, name, samples } of heard) {
      if (!Array.contains(verdicts, cue._tag)) {
        assert.isBelow(audible(samples), 0.75, name);
        assert.isBelow(loudness, -20, name);
      }
    }
  });

  it("cada uno tiene su nombre", () => {
    assert.strictEqual(
      new Set(Array.map(heard, ({ name }) => name)).size,
      Cue.all.length
    );
  });

  it("una jugada de nueve cartas seguidas crece sin saturar", () => {
    const turn = Array.flatMap(Array.range(0, 8), (step) => {
      const at = step * 0.4;

      return [
        [at, Cued.Swings.make({})],
        [at + Beats.LAND, Cued.Slaps.make({})],
        [at + Beats.LAND, Cued.Scores.make({ step, weight: 1 })],
      ] as const;
    });

    const samples = together(turn);

    const partOf = (from: number, to: number) =>
      Meter.loudness(samples.slice(from * Synth.RATE, to * Synth.RATE));

    assert.isBelow(Meter.peak(samples), -6);
    // Sube de tono, no de volumen: como mucho, un par de decibelios.
    assert.isBelow(Math.abs(partOf(2, 4) - partOf(0, 1)), 3);
  });
});
