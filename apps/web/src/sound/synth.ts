import { Array, Data } from "effect";

// Walking the samples by index is thirty times faster than with `entries()`. It
// matters here, because each sound is made while playing.

export const RATE = 44_100;

/** A harmonic: how many times the note, how loud and how long. */
export type Partial = readonly [ratio: number, level: number, lasts: number];

interface Swell {
  readonly at: number;
  readonly attack: number;
  readonly lasts: number;
  readonly level: number;
}

/** What is added up to make a sound. */
export type Layer = Data.TaggedEnum<{
  /** Air: noise through a filter that moves from `from` to `to`. */
  Breath: Swell & {
    readonly from: number;
    readonly to: number;
    /** From 0, very closed, to 1, open. */
    readonly width: number;
  };
  /** Note: `to` is where it falls or rises while it sounds. */
  Tone: Swell & {
    readonly from: number;
    readonly partials: readonly Partial[];
    readonly to: number;
  };
}>;

export const Layered = Data.taggedEnum<Layer>();

type Breath = Data.TaggedEnum.Value<Layer, "Breath">;

type Tone = Data.TaggedEnum.Value<Layer, "Tone">;

const samplesIn = (seconds: number) => Math.round(seconds * RATE);

/** At e^-6.9 the sound has dropped 60 dB. */
const SILENCE = 6.9;

/**
 * The last milliseconds go down to zero: without this, every cut would click.
 */
const RELEASE = 0.012;

/** The shape of the volume, sample by sample. */
const envelopeOf = ({ attack, lasts }: Pick<Swell, "attack" | "lasts">) => {
  const count = samplesIn(lasts);
  const rise = Math.max(1, samplesIn(attack));
  const release = samplesIn(RELEASE);
  const fall = Math.exp(-SILENCE / count);
  const swell = new Float32Array(count);

  let level = 1;

  for (let index = 0; index < count; index += 1) {
    const edge = Math.min(1, index / rise, (count - index) / release);

    swell[index] = level * edge;
    level *= index < rise ? 1 : fall;
  }

  return swell;
};

/** The same noise every time: a sound does not change from game to game. */
const noiseFrom = (seed: number) => {
  let state = seed;

  return () => {
    state = (state * 16_807) % 2_147_483_647;

    return (state / 2_147_483_647) * 2 - 1;
  };
};

const addTone = (out: Float32Array, tone: Tone) => {
  const start = samplesIn(tone.at);
  const bend = (tone.to / tone.from) ** (1 / samplesIn(tone.lasts));

  for (const [ratio, level, lasts] of tone.partials) {
    const envelope = envelopeOf({
      attack: tone.attack,
      lasts: tone.lasts * lasts,
    });

    const gain = level * tone.level;

    let phase = 0;
    let turn = (2 * Math.PI * tone.from * ratio) / RATE;

    for (let index = 0; index < envelope.length; index += 1) {
      phase += turn;
      turn *= bend;
      out[start + index] =
        (out[start + index] ?? 0) +
        Math.sin(phase) * gain * (envelope[index] ?? 0);
    }
  }
};

/** State-variable filter: it stays stable even while the band moves. */
const addBreath = (out: Float32Array, breath: Breath, seed: number) => {
  const start = samplesIn(breath.at);
  const envelope = envelopeOf(breath);
  const bend = (breath.to / breath.from) ** (1 / envelope.length);
  const hiss = noiseFrom(seed);
  const damping = 0.12 + breath.width * 1.6;

  let center = breath.from;
  let low = 0;
  let band = 0;

  for (let index = 0; index < envelope.length; index += 1) {
    const g = Math.tan((Math.PI * center) / RATE);

    const high =
      (hiss() - (damping + g) * band - low) / (1 + g * (g + damping));

    const middle = g * high + band;

    band = g * high + middle;
    low = g * middle + (g * middle + low);
    out[start + index] =
      (out[start + index] ?? 0) +
      middle * damping * breath.level * (envelope[index] ?? 0);
    center *= bend;
  }
};

/** The first bounces in a wooden box: less dry, without an echo. */
const reflections: readonly (readonly [seconds: number, level: number])[] = [
  [0.0113, 0.2],
  [0.0191, -0.15],
  [0.0297, 0.12],
  [0.0431, -0.09],
  [0.0613, 0.065],
  [0.0839, -0.045],
];

const TAIL = 0.0839;

const inRoom = (dry: Float32Array) => {
  const wet = new Float32Array(dry);

  for (const [seconds, level] of reflections) {
    const lag = samplesIn(seconds);

    for (let index = lag; index < wet.length; index += 1) {
      wet[index] = (wet[index] ?? 0) + (dry[index - lag] ?? 0) * level;
    }
  }

  return wet;
};

export const mix = (layers: readonly Layer[]): Float32Array => {
  const seconds = Math.max(...Array.map(layers, ({ at, lasts }) => at + lasts));
  const out = new Float32Array(samplesIn(seconds + TAIL) + 1);

  for (const [index, layer] of layers.entries()) {
    Layered.$match(layer, {
      Breath: (breath) => {
        addBreath(out, breath, 1009 + index * 7919);
      },
      Tone: (tone) => {
        addTone(out, tone);
      },
    });
  }

  return inRoom(out);
};
