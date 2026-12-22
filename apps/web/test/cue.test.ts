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

/** How long it lasts until it is 45 dB below its peak. */
const audible = (samples: Float32Array) => {
  const floor = Meter.amplitude(Meter.peak(samples) - 45);

  return (
    samples.findLastIndex((sample) => Math.abs(sample) > floor) / Synth.RATE
  );
};

/** Adds sounds up as the browser would, before the limiter. */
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

describe("the sounds", () => {
  it("do not clip or end with a click", () => {
    for (const { name, samples } of heard) {
      assert.isBelow(Meter.peak(samples), -9, name);
      assert.isBelow(Math.abs(samples.at(-1) ?? 1), 0.0005, name);
      assert.isTrue(samples.every(Number.isFinite), name);
    }
  });

  it("are soft and short if they repeat", () => {
    for (const { cue, loudness, name, samples } of heard) {
      if (!Array.contains(verdicts, cue._tag)) {
        assert.isBelow(audible(samples), 0.75, name);
        assert.isBelow(loudness, -20, name);
      }
    }
  });

  it("have a name each", () => {
    assert.strictEqual(
      new Set(Array.map(heard, ({ name }) => name)).size,
      Cue.all.length
    );
  });

  it("grow without clipping in a move of nine cards in a row", () => {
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
    // It rises in pitch, not in volume: a couple of decibels at most.
    assert.isBelow(Math.abs(partOf(2, 4) - partOf(0, 1)), 3);
  });
});
