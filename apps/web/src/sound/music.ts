import { Effect } from "effect";
import type { Option } from "effect";

import { marea } from "./marea.js";

/** Una pieza ya hecha muestras: su final enlaza con su principio. */
export interface Piece {
  readonly left: Float32Array<ArrayBuffer>;
  readonly rate: number;
  readonly right: Float32Array<ArrayBuffer>;
}

/**
 * Deja una de cada dos muestras: la mitad de memoria. Antes quita lo que ya no
 * cabría, por encima de 7 kHz, donde Marea no tiene nada que se oiga. Da la
 * vuelta por los extremos, así que el bucle sigue enlazando. Viaja como texto
 * a otro hilo: no puede usar nada de fuera de sí misma.
 */
export const halve = (samples: Float32Array): Float32Array<ArrayBuffer> => {
  const reach = 47;
  const { length } = samples;
  const weights = new Float64Array(reach + 1);
  const half = new Float32Array(length / 2);

  // Los pares valen cero: de ahí que solo se recorran los impares.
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

/** Lo que hace el otro hilo. */
export const script = `const halve = ${halve.toString()};
const piece = (${marea.toString()})();
const left = halve(piece.left);
const right = halve(piece.right);
postMessage({ left, rate: piece.rate / 2, right }, [left.buffer, right.buffer]);`;

/**
 * Componer tarda unos segundos: en otro hilo, la mesa no se para. Si el
 * navegador no lo deja, se juega sin música antes que con tirones.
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
          // Cerrarlo devuelve lo que ha gastado en componer.
          worker.terminate();
          URL.revokeObjectURL(url);
        })
      )
    );
  }
);
