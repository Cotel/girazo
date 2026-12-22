import { Effect } from "effect";
import type { Option } from "effect";

import { marea } from "./marea.js";

/** A piece already turned into samples: its end joins its beginning. */
export interface Piece {
  readonly left: Float32Array<ArrayBuffer>;
  readonly rate: number;
  readonly right: Float32Array<ArrayBuffer>;
}

/**
 * Keeps one of every two samples: half the memory. First it removes what would
 * no longer fit, above 7 kHz, where Marea has nothing you can hear. It wraps
 * around the ends, so the loop still joins. It travels to a worker as text: it
 * cannot use anything from outside itself.
 */
export const halve = (samples: Float32Array): Float32Array<ArrayBuffer> => {
  const reach = 47;
  const { length } = samples;
  const weights = new Float64Array(reach + 1);
  const half = new Float32Array(length / 2);

  // The even ones are zero, so only the odd ones are visited.
  for (let away = 1; away <= reach; away += 2) {
    const angle = (Math.PI * away) / 2;
    const turn = (Math.PI * away) / (reach + 1);

    weights[away] =
      (Math.sin(angle) / angle / 2) *
      (0.42 + 0.5 * Math.cos(turn) + 0.08 * Math.cos(2 * turn));
  }

  for (let index = 0; index < half.length; index += 1) {
    const at = index * 2;

    let sum = (samples[at] ?? 0) / 2;

    for (let away = 1; away <= reach; away += 2) {
      const before = samples[(at - away + length) % length] ?? 0;
      const after = samples[(at + away) % length] ?? 0;

      sum += (before + after) * (weights[away] ?? 0);
    }

    half[index] = sum;
  }

  return half;
};

/** What the worker does. */
export const script = `const halve = ${halve.toString()};
const piece = (${marea.toString()})();
const left = halve(piece.left);
const right = halve(piece.right);
postMessage({ left, rate: piece.rate / 2, right }, [left.buffer, right.buffer]);`;

/**
 * Composing takes a few seconds: in a worker, the table does not stall. If the
 * browser does not allow one, better no music than a jerky game.
 */
export const compose: Effect.Effect<Option.Option<Piece>> = Effect.suspend(
  () => {
    const url = URL.createObjectURL(
      new Blob([script], { type: "text/javascript" })
    );

    const worker = new Worker(url);

    return Effect.callback<Option.Option<Piece>>((resume) => {
      worker.addEventListener("message", ({ data }: MessageEvent<Piece>) => {
        resume(Effect.succeedSome(data));
      });
      worker.addEventListener("error", () => {
        resume(Effect.succeedNone);
      });
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          // Closing it gives back what composing has used.
          worker.terminate();
          URL.revokeObjectURL(url);
        })
      )
    );
  }
);
