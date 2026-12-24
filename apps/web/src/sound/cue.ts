import * as Card from "@girazo/rules/card";
import { Array, Schema } from "effect";

import * as Meter from "./meter.ts";
import * as Synth from "./synth.ts";
import { pitch } from "./tuning.ts";

const StepSchema = Schema.Int;

/** The cards that act on what happens to others, each with its own voice. */
const PassiveSchema = Schema.Literals([...Card.WatcherSchema.literals, "Yoyo"]);

type Passive = typeof PassiveSchema.Type;

/** Everything that can sound on the table. */
export const CueSchema = Schema.TaggedUnion({
  Arrives: {},
  Bites: {},
  Clones: {},
  /** Each card counted by another: `step` goes up with the count. */
  Counts: { step: StepSchema },
  /** The x2 lands on what was scored. */
  Doubles: { step: StepSchema },
  /** Cherry leaves an x2 waiting. */
  DoublingWaits: {},
  Drops: {},
  EndsTurn: {},
  Freezes: {},
  Locks: {},
  Looks: {},
  Loses: {},
  PassesRound: {},
  Picks: { step: StepSchema },
  ReachesGoal: {},
  Reacts: { kind: PassiveSchema },
  Refuses: {},
  /** `price` is what is paid to straighten: 0 if it is free. */
  Rises: { price: Schema.Int },
  /** `weight` from 0 to 2: few points, quite a few or many. */
  Scores: { step: StepSchema, weight: Schema.Int },
  Slaps: {},
  Spends: {},
  Swings: {},
  TurnsBack: {},
  Wins: {},
});

export type Cue = typeof CueSchema.Type;

export const Cued = CueSchema.cases;

/** The highest step: above it, the scale starts to grate. */
export const TOP_STEP = 9;

export const TOP_PRICE = 6;

export const TOP_WEIGHT = 2;

interface Recipe {
  readonly layers: readonly Synth.Layer[];
  /** How loud it should be heard, measured as in `Meter.loudness`. */
  readonly loudness: number;
}

const { Breath, Tone } = Synth.Layered;

interface Struck {
  readonly at?: number;
  readonly lasts?: number;
  readonly level?: number;
}

const wood: readonly Synth.Partial[] = [
  [1, 1, 1],
  [2, 0.16, 0.6],
  [4, 0.1, 0.28],
];

const glass: readonly Synth.Partial[] = [
  [1, 1, 1],
  [2, 0.4, 0.8],
  [3, 0.22, 0.5],
  [5.4, 0.07, 0.18],
];

const felt: readonly Synth.Partial[] = [
  [1, 1, 1],
  [2, 0.07, 0.5],
];

const strike =
  (partials: readonly Synth.Partial[]) =>
  (hertz: number, { at = 0, lasts = 0.45, level = 1 }: Struck = {}) =>
    Tone({ at, attack: 0.004, from: hertz, lasts, level, partials, to: hertz });

const marimba = strike(wood);

const bell = strike(glass);

const muted = strike(felt);

const thump = ({ at = 0, lasts = 0.13, level = 1 }: Struck = {}) =>
  Tone({
    at,
    attack: 0.003,
    from: 165,
    lasts,
    level,
    partials: felt,
    to: 68,
  });

const paper = ({ at = 0, lasts = 0.05, level = 1 }: Struck = {}) =>
  Breath({
    at,
    attack: 0.002,
    from: 2600,
    lasts,
    level,
    to: 900,
    width: 0.9,
  });

const swish = (from: number, to: number, lasts: number) =>
  Breath({
    at: 0,
    attack: lasts * 0.55,
    from,
    lasts: lasts * 1.8,
    level: 1,
    to,
    width: 0.45,
  });

/** One rising note per price paid: you hear how much it costs by now. */
const climb = (price: number) =>
  Array.makeBy(price, (index) =>
    marimba(pitch(index + 1), {
      at: 0.05 + index * 0.05,
      lasts: index === price - 1 ? 0.4 : 0.14,
      level: 0.5 + (0.5 * (index + 1)) / price,
    })
  );

const phrase = (
  steps: readonly number[],
  {
    gap,
    lasts,
    voice,
  }: { gap: number; lasts: number; voice: ReturnType<typeof strike> }
) =>
  Array.map(steps, (step, index) =>
    voice(pitch(step), { at: index * gap, lasts })
  );

const voices: Record<Passive, Recipe> = {
  /** A single clear ring. */
  Bell: {
    layers: [
      bell(pitch(12), { lasts: 0.55 }),
      bell(pitch(12) * 2.76, { lasts: 0.22, level: 0.25 }),
    ],
    loudness: -28,
  },
  /** Ice settling, low and hollow. */
  Igloo: {
    layers: [
      paper({ lasts: 0.03, level: 0.5 }),
      bell(pitch(4), { lasts: 0.35, level: 0.8 }),
      bell(pitch(1), { at: 0.07, lasts: 0.45 }),
    ],
    loudness: -28,
  },
  /** The flame catches. */
  Lantern: {
    layers: [
      Breath({
        at: 0,
        attack: 0.03,
        from: 600,
        lasts: 0.2,
        level: 0.8,
        to: 1500,
        width: 0.8,
      }),
      marimba(pitch(7), { at: 0.05, lasts: 0.35 }),
    ],
    loudness: -28,
  },
  /** It winds up its string. */
  Yoyo: {
    layers: [
      swish(500, 2400, 0.14),
      Tone({
        at: 0.02,
        attack: 0.01,
        from: pitch(1),
        lasts: 0.24,
        level: 0.9,
        partials: felt,
        to: pitch(8),
      }),
    ],
    loudness: -29,
  },
};

const recipeOf = CueSchema.match({
  Arrives: (): Recipe => ({
    layers: [
      Breath({
        at: 0,
        attack: 0.05,
        from: 700,
        lasts: 0.16,
        level: 0.8,
        to: 1900,
        width: 0.7,
      }),
      paper({ at: 0.12, lasts: 0.04 }),
    ],
    loudness: -32,
  }),
  Bites: (): Recipe => ({
    layers: [
      paper({ lasts: 0.06, level: 1.4 }),
      paper({ at: 0.07, lasts: 0.05 }),
      Tone({
        at: 0.09,
        attack: 0.01,
        from: 330,
        lasts: 0.2,
        level: 0.8,
        partials: felt,
        to: 98,
      }),
    ],
    loudness: -27,
  }),
  Clones: (): Recipe => ({
    layers: [
      bell(pitch(5), { lasts: 0.3 }),
      bell(pitch(5) * 1.004, { at: 0.11, lasts: 0.4, level: 0.8 }),
      bell(pitch(8), { at: 0.11, lasts: 0.4, level: 0.4 }),
    ],
    loudness: -27,
  }),
  Counts: ({ step }): Recipe => ({
    layers: [marimba(pitch(step), { lasts: 0.13 })],
    loudness: -31,
  }),
  Doubles: ({ step }): Recipe => ({
    layers: [
      thump({ level: 0.9 }),
      bell(pitch(step), { lasts: 0.4 }),
      bell(pitch(step + 5), { at: 0.045, lasts: 0.6, level: 0.7 }),
    ],
    loudness: -22,
  }),
  DoublingWaits: (): Recipe => ({
    layers: [
      bell(pitch(3), { lasts: 0.3, level: 0.6 }),
      bell(pitch(8), { at: 0.09, lasts: 0.55, level: 0.8 }),
    ],
    loudness: -28,
  }),
  Drops: (): Recipe => ({
    layers: [
      muted(pitch(-2), { lasts: 0.12 }),
      muted(pitch(8), { lasts: 0.06, level: 0.4 }),
    ],
    loudness: -35,
  }),
  EndsTurn: (): Recipe => ({
    layers: [
      swish(1400, 380, 0.2),
      thump({ at: 0.13, lasts: 0.2, level: 0.8 }),
      muted(pitch(-5), { at: 0.13, lasts: 0.35, level: 0.5 }),
    ],
    loudness: -28,
  }),
  Freezes: (): Recipe => ({
    layers: [
      Breath({
        at: 0,
        attack: 0.01,
        from: 5200,
        lasts: 0.2,
        level: 0.5,
        to: 8200,
        width: 0.3,
      }),
      bell(pitch(13), { lasts: 0.22, level: 0.5 }),
      bell(pitch(10), { at: 0.05, lasts: 0.4, level: 0.6 }),
    ],
    loudness: -30,
  }),
  /** The shackle clicks, and then the body shuts. */
  Locks: (): Recipe => ({
    layers: [
      paper({ lasts: 0.03, level: 0.7 }),
      muted(pitch(4), { lasts: 0.08, level: 0.6 }),
      paper({ at: 0.11, lasts: 0.045, level: 1 }),
      muted(pitch(-3), { at: 0.11, lasts: 0.3, level: 0.9 }),
      thump({ at: 0.11, lasts: 0.25, level: 1.2 }),
    ],
    loudness: -26,
  }),
  Looks: (): Recipe => ({
    layers: [
      Breath({
        at: 0,
        attack: 0.012,
        from: 1900,
        lasts: 0.045,
        level: 1,
        to: 2700,
        width: 0.8,
      }),
    ],
    loudness: -44,
  }),
  Loses: (): Recipe => ({
    layers: [
      ...phrase([4, 2, 1], { gap: 0.19, lasts: 0.6, voice: muted }),
      muted(pitch(-1), { at: 0.6, lasts: 1.3 }),
      muted(pitch(-6), { at: 0.6, lasts: 1.3, level: 0.7 }),
    ],
    loudness: -24,
  }),
  PassesRound: (): Recipe => ({
    layers: [
      ...phrase([3, 5, 7], { gap: 0.09, lasts: 0.4, voice: marimba }),
      marimba(pitch(8), { at: 0.27, lasts: 0.9 }),
      bell(pitch(10), { at: 0.36, lasts: 0.9, level: 0.45 }),
      marimba(pitch(0), { at: 0.27, lasts: 0.9, level: 0.7 }),
    ],
    loudness: -22,
  }),
  Picks: ({ step }): Recipe => ({
    layers: [
      paper({ lasts: 0.02, level: 0.4 }),
      marimba(pitch(step), { lasts: 0.18 }),
    ],
    loudness: -33,
  }),
  ReachesGoal: (): Recipe => ({
    layers: [
      bell(pitch(8), { lasts: 0.3, level: 0.7 }),
      bell(pitch(10), { at: 0.08, lasts: 0.7 }),
    ],
    loudness: -26,
  }),
  Reacts: ({ kind }): Recipe => voices[kind],
  Refuses: (): Recipe => ({
    layers: [
      muted(pitch(-5), { lasts: 0.08 }),
      muted(pitch(-5), { at: 0.085, lasts: 0.1 }),
    ],
    loudness: -35,
  }),
  Rises: ({ price }): Recipe => ({
    layers: [
      swish(520, 2100, 0.17),
      ...(price === 0
        ? [marimba(pitch(0), { at: 0.1, lasts: 0.3, level: 0.6 })]
        : climb(price)),
    ],
    loudness: -29 + price * 0.6,
  }),
  Scores: ({ step, weight }): Recipe => ({
    layers: [
      marimba(pitch(step), { lasts: 0.5 }),
      ...Array.map(Array.take([3, 5], weight), (above, index): Synth.Layer =>
        marimba(pitch(step + above), {
          at: 0.05 * (index + 1),
          lasts: 0.6,
          level: 0.6,
        })
      ),
    ],
    loudness: -26 + weight * 1.5,
  }),
  Slaps: (): Recipe => ({
    layers: [thump(), paper({ lasts: 0.045, level: 1.1 })],
    loudness: -27,
  }),
  Spends: (): Recipe => ({
    layers: [
      muted(pitch(2), { lasts: 0.09 }),
      muted(pitch(0), { at: 0.06, lasts: 0.14 }),
    ],
    loudness: -31,
  }),
  Swings: (): Recipe => ({
    layers: [swish(480, 1500, 0.15)],
    loudness: -36,
  }),
  TurnsBack: (): Recipe => ({
    layers: [
      swish(1700, 520, 0.15),
      muted(pitch(1), { lasts: 0.1, level: 0.5 }),
      muted(pitch(-1), { at: 0.07, lasts: 0.16, level: 0.5 }),
    ],
    loudness: -32,
  }),
  Wins: (): Recipe => ({
    layers: [
      ...phrase([0, 2, 3, 5, 7, 8], {
        gap: 0.105,
        lasts: 0.5,
        voice: marimba,
      }),
      ...Array.map([0, 5, 7, 8, 10], (step): Synth.Layer =>
        marimba(pitch(step), { at: 0.68, lasts: 1.9, level: 0.7 })
      ),
      bell(pitch(12), { at: 0.86, lasts: 1.2, level: 0.35 }),
      bell(pitch(15), { at: 1.02, lasts: 1.4, level: 0.3 }),
    ],
    loudness: -21,
  }),
});

/** The samples of a sound, already at its own volume. */
export const render = (cue: Cue): Float32Array => {
  const { layers, loudness } = recipeOf(cue);
  const samples = Synth.mix(layers);
  const gain = Meter.amplitude(loudness - Meter.loudness(samples));

  return samples.map((sample) => sample * gain);
};

/** One name per distinct sound, so none is made twice. */
export const nameOf = (cue: Cue) => Array.join(Object.values(cue), "/");

const steps = Array.range(0, TOP_STEP);

/** Every sound the game can ask for. */
export const all: readonly Cue[] = [
  Cued.Looks.make({}),
  Cued.Swings.make({}),
  Cued.Slaps.make({}),
  Cued.Arrives.make({}),
  ...Array.map(steps, (step) => Cued.Picks.make({ step })),
  ...Array.map(Array.range(0, TOP_PRICE), (price) =>
    Cued.Rises.make({ price })
  ),
  ...Array.flatMap(steps, (step) =>
    Array.map(Array.range(0, TOP_WEIGHT), (weight) =>
      Cued.Scores.make({ step, weight })
    )
  ),
  ...Array.map(steps, (step) => Cued.Counts.make({ step })),
  Cued.Spends.make({}),
  Cued.EndsTurn.make({}),
  Cued.Freezes.make({}),
  Cued.Locks.make({}),
  Cued.Clones.make({}),
  Cued.Bites.make({}),
  Cued.Drops.make({}),
  Cued.Refuses.make({}),
  ...Array.map(PassiveSchema.literals, (kind) => Cued.Reacts.make({ kind })),
  Cued.TurnsBack.make({}),
  Cued.DoublingWaits.make({}),
  ...Array.map(steps, (step) => Cued.Doubles.make({ step })),
  Cued.ReachesGoal.make({}),
  Cued.PassesRound.make({}),
  Cued.Wins.make({}),
  Cued.Loses.make({}),
];
