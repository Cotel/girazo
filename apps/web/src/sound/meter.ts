import { Array } from "effect";

import * as Synth from "./synth.ts";

interface Filter {
  readonly a1: number;
  readonly a2: number;
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
}

// Los dos filtros con los que ITU-R BS.1770 imita al oído, a 44,1 kHz: los
// agudos pesan más y los graves profundos, casi nada.
const shelf: Filter = {
  a1: -1.66365511325602,
  a2: 0.712595428073226,
  b0: 1.530841230050348,
  b1: -2.650979995154729,
  b2: 1.169079079921587,
};

const highPass: Filter = {
  a1: -1.989169673629796,
  a2: 0.989199035787039,
  b0: 1,
  b1: -2,
  b2: 1,
};

const filtered = (
  samples: Float32Array,
  { a1, a2, b0, b1, b2 }: Filter
): Float32Array => {
  const out = new Float32Array(samples.length);

  let first = 0;
  let second = 0;

  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index] ?? 0;
    const value = b0 * sample + first;

    first = b1 * sample - a1 * value + second;
    second = b2 * sample - a2 * value;
    out[index] = value;
  }

  return out;
};

const decibels = (amplitude: number) => 20 * Math.log10(amplitude + 1e-9);

export const amplitude = (level: number) => 10 ** (level / 20);

const total = (
  samples: Float32Array,
  add: (sum: number, sample: number) => number
) => {
  let sum = 0;

  for (const sample of samples) {
    sum = add(sum, sample);
  }

  return sum;
};

export const peak = (samples: Float32Array) =>
  decibels(total(samples, (most, sample) => Math.max(most, Math.abs(sample))));

const WINDOW = 0.1;

/** Lo fuerte que se oye la décima de segundo más fuerte. */
export const loudness = (samples: Float32Array) => {
  const heard = filtered(filtered(samples, shelf), highPass);
  const size = Math.round(WINDOW * Synth.RATE);
  const hop = Math.round(size / 4);
  const windows = Math.max(1, Math.ceil((heard.length - size) / hop) + 1);

  const powers = Array.makeBy(windows, (index) =>
    total(
      heard.subarray(index * hop, index * hop + size),
      (sum, sample) => sum + sample * sample
    )
  );

  return decibels(Math.sqrt(Math.max(...powers) / size));
};
