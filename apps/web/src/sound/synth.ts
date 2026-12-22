import { Array, Data } from "effect";

// Recorrer las muestras por índice es treinta veces más rápido que con
// `entries()`: aquí se nota, porque cada sonido se hace mientras se juega.

/** Muestras por segundo. */
export const RATE = 44_100;

/** Un armónico: cuántas veces la nota, cuánto suena y cuánto dura. */
export type Partial = readonly [ratio: number, level: number, lasts: number];

interface Swell {
  readonly at: number;
  readonly attack: number;
  readonly lasts: number;
  readonly level: number;
}

/** Lo que se suma para hacer un sonido. */
export type Layer = Data.TaggedEnum<{
  /** Aire: ruido que pasa por un filtro que se mueve de `from` a `to`. */
  Breath: Swell & {
    readonly from: number;
    readonly to: number;
    /** De 0, muy cerrado, a 1, abierto. */
    readonly width: number;
  };
  /** Nota: `to` es adonde cae o sube mientras suena. */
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

/** Con e^-6,9 el sonido ha bajado 60 dB. */
const SILENCE = 6.9;

/** Los últimos milisegundos bajan a cero: sin esto, cada corte haría clic. */
const RELEASE = 0.012;

/** La forma del volumen, muestra a muestra. */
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

/** El mismo ruido cada vez: un sonido no cambia de una partida a otra. */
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

/** Filtro de variables de estado: sigue estable aunque la banda se mueva. */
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

/** Los primeros rebotes de una caja de madera: quitan lo seco sin eco. */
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
