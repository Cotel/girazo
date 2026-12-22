import { Array, Effect, Option } from "effect";

import * as Settings from "../settings.ts";
import * as Cue from "./cue.ts";
import * as Music from "./music.ts";
import * as Synth from "./synth.ts";

export interface Playing {
  readonly level: number;
  /** From -1, on the left, to 1. */
  readonly pan: number;
}

interface Graph {
  readonly context: AudioContext;
  readonly effects: GainNode;
  readonly master: GainNode;
  readonly music: GainNode;
}

interface Waiting extends Playing {
  readonly askedAt: number;
  readonly cue: Cue.Cue;
}

/** The first tap turns the audio on and asks for its sound almost at once. */
const PATIENCE_MS = 400;

/** Two equal sounds closer than this would only add volume. */
const SAME_MS = 28;

const CROWD = 18;

const FADE = 0.12;

/** Low enough for even the softest effect to be heard. */
const MUSIC_LEVEL = 0.28;

/** How long the music takes to reach its level at the start. */
const MUSIC_ENTERS = 1.5;

/** What browsers count as a gesture: with a mouse, pressing is enough. */
const GESTURES = [
  "mousedown",
  "pointerup",
  "touchend",
  "click",
  "keydown",
] as const;

/** A ceiling, so many cards at once do not clip. */
const limiterFor = (context: AudioContext) => {
  const limiter = context.createDynamicsCompressor();
  const trim = context.createGain();

  limiter.threshold.value = -8;
  limiter.knee.value = 4;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;

  // The browser's compressor raises the volume by itself: here it is given
  // back.
  trim.gain.value = 0.6;
  limiter.connect(trim).connect(context.destination);

  return limiter;
};

const build = (): Graph => {
  const context = new AudioContext({ latencyHint: "interactive" });
  const master = context.createGain();
  const effects = context.createGain();
  const music = context.createGain();

  effects.connect(master);
  music.connect(master);
  master.connect(limiterFor(context));

  return { context, effects, master, music };
};

const bufferOf = (samples: Float32Array) => {
  const buffer = new AudioBuffer({
    length: samples.length,
    sampleRate: Synth.RATE,
  });

  buffer.getChannelData(0).set(samples);

  return buffer;
};

/** How much is copied at once: a millisecond or two on a phone. */
const SLICE = 2 ** 18;

/** Copies the piece in chunks, so 22 MB at once do not hold up a frame. */
const pieceBuffer = Effect.fn("pieceBuffer")(function* copyPiece({
  left,
  rate,
  right,
}: Music.Piece) {
  const buffer = new AudioBuffer({
    length: left.length,
    numberOfChannels: 2,
    sampleRate: rate,
  });

  for (const [channel, samples] of [left, right].entries()) {
    for (let from = 0; from < samples.length; from += SLICE) {
      buffer.copyToChannel(samples.subarray(from, from + SLICE), channel, from);
      yield* Effect.sleep("4 millis");
    }
  }

  return buffer;
});

/** On an iPhone, play without cutting off the player's own music. */
const mixWithOthers = () => {
  if ("audioSession" in navigator && navigator.audioSession instanceof Object) {
    Object.assign(navigator.audioSession, { type: "ambient" });
  }
};

export const make = (initial: Settings.Settings) => {
  const buffers = new Map<string, AudioBuffer>();
  const playedAt = new Map<string, number>();

  let settings = initial;
  let graph: Graph | null = null;
  let waiting: readonly Waiting[] = [];
  let sounding = 0;
  let isStuck = false;
  let maybeMusic: Option.Option<AudioBuffer> = Option.none();
  let isComposing = false;
  let track: AudioBufferSourceNode | null = null;

  const prepare = (cue: Cue.Cue) => {
    const name = Cue.nameOf(cue);

    const buffer = buffers.get(name) ?? bufferOf(Cue.render(cue));

    buffers.set(name, buffer);

    return buffer;
  };

  const sound = (
    { context, effects }: Graph,
    { cue, level, pan }: Playing & { readonly cue: Cue.Cue }
  ) => {
    const source = context.createBufferSource();
    const gain = context.createGain();
    const panner = context.createStereoPanner();

    source.buffer = prepare(cue);
    gain.gain.value = level;
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(effects);
    sounding += 1;
    source.addEventListener("ended", () => {
      sounding -= 1;
      panner.disconnect();
    });
    source.start();
  };

  const startMusic = ({ context, music }: Graph) => {
    if (Option.isNone(maybeMusic) || track !== null) {
      return;
    }

    const entrance = context.createGain();
    const now = context.currentTime;

    entrance.gain.setValueAtTime(0, now);
    entrance.gain.linearRampToValueAtTime(MUSIC_LEVEL, now + MUSIC_ENTERS);
    entrance.connect(music);
    track = context.createBufferSource();
    track.buffer = maybeMusic.value;
    // The browser repeats at the exact sample: there is no gap between loops.
    track.loop = true;
    track.connect(entrance);
    track.start();
  };

  const composeMusic = async () => {
    if (isComposing) {
      return;
    }

    isComposing = true;

    maybeMusic = await Effect.runPromise(
      Effect.flatMap(
        Music.compose,
        Option.match({
          onNone: () => Effect.succeedNone,
          onSome: (piece) => Effect.asSome(pieceBuffer(piece)),
        })
      )
    );

    if (graph !== null) {
      startMusic(graph);
    }
  };

  /**
   * Composed on load, without waiting for the first touch, so it plays as soon
   * as the browser allows. Nothing is spent on it while muted.
   */
  const wantMusic = () => {
    if (Settings.isSilent(settings.music)) {
      return;
    }

    void composeMusic();

    if (graph !== null) {
      startMusic(graph);
    }
  };

  const setGain = ({ context }: Graph, { gain }: GainNode, value: number) => {
    gain.setTargetAtTime(value, context.currentTime, FADE / 4);
  };

  const tune = (next: Settings.Settings) => {
    settings = next;

    if (graph !== null) {
      setGain(graph, graph.effects, Settings.gainOf(next.effects));
      setGain(graph, graph.music, Settings.gainOf(next.music));
    }

    wantMusic();
  };

  const playWaiting = () => {
    const now = performance.now();

    const recent = Array.filter(
      waiting,
      ({ askedAt }) => now - askedAt < PATIENCE_MS
    );

    waiting = [];

    if (graph !== null) {
      for (const one of recent) {
        sound(graph, one);
      }
    }
  };

  const open = () => {
    const opened = build();

    graph = opened;
    track = null;
    sounding = 0;
    isStuck = false;
    opened.effects.gain.value = Settings.gainOf(settings.effects);
    opened.music.gain.value = Settings.gainOf(settings.music);
    opened.context.addEventListener("statechange", () => {
      if (opened === graph && opened.context.state === "running") {
        playWaiting();
      }
    });
    mixWithOthers();
    wantMusic();

    return opened;
  };

  const resume = async ({ context }: Graph) => {
    try {
      await context.resume();
    } catch {
      // Safari refuses during a phone call: the next tap tries again.
    }
  };

  /** The browser only allows sound from within a tap or a key press. */
  const wake = () => {
    if (graph !== null && isStuck) {
      void graph.context.close();
      graph = null;
    }

    const awake = graph ?? open();

    if (awake.context.state !== "running") {
      void resume(awake);
    }
  };

  // After the phone is locked, Safari may say it is playing with its clock
  // stopped. Then only opening another audio context works, and that takes a
  // tap.
  const checkClock = (checked: Graph) => {
    const { currentTime } = checked.context;

    globalThis.setTimeout(() => {
      if (checked === graph && !document.hidden) {
        isStuck = checked.context.currentTime === currentTime;
      }
    }, 600);
  };

  const showOrHide = async () => {
    const shown = graph;

    if (shown === null) {
      return;
    }

    if (document.hidden) {
      setGain(shown, shown.master, 0);
      globalThis.setTimeout(() => {
        if (document.hidden && shown.context.state === "running") {
          void shown.context.suspend();
        }
      }, FADE * 1000);

      return;
    }

    await resume(shown);
    setGain(shown, shown.master, 1);
    checkClock(shown);
  };

  for (const gesture of GESTURES) {
    globalThis.addEventListener(gesture, wake, { capture: true });
  }

  document.addEventListener("visibilitychange", () => {
    void showOrHide();
  });
  wantMusic();

  return {
    play: (cue: Cue.Cue, { level, pan }: Playing) => {
      const now = performance.now();
      const name = Cue.nameOf(cue);

      const isRepeated = now - (playedAt.get(name) ?? -SAME_MS) < SAME_MS;

      if (
        document.hidden ||
        isRepeated ||
        sounding >= CROWD ||
        Settings.isSilent(settings.effects)
      ) {
        return;
      }

      playedAt.set(name, now);

      if (graph !== null && graph.context.state === "running") {
        sound(graph, { cue, level, pan });
      } else {
        waiting = [...waiting, { askedAt: now, cue, level, pan }];
      }
    },
    /** Makes the samples before they are needed. */
    prepare: (cue: Cue.Cue) => {
      prepare(cue);
    },
    tune,
  };
};

export type Speaker = ReturnType<typeof make>;
