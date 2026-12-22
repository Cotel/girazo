import { Array } from "effect";
import { gsap } from "gsap";

export interface Entry {
  readonly act: () => void;
  readonly at: number;
}

/** Al encadenar jugadas, lo que quede de la anterior se da prisa. */
export const HURRY = 2.4;

/** Lo que aún tiene que pasar en la mesa. Nadie espera a que acabe. */
export const make = () => {
  let running: readonly gsap.core.Timeline[] = [];

  return {
    add: (entries: readonly Entry[]) => {
      if (Array.isReadonlyArrayEmpty(entries)) {
        return;
      }

      const timeline = gsap.timeline({
        onComplete: () => {
          running = Array.filter(running, (other) => other !== timeline);
        },
      });

      for (const { act, at } of entries) {
        timeline.call(act, [], at);
      }

      running = [...running, timeline];
    },
    /** Al deshacer, lo que faltaba ya no ha pasado. */
    cut: () => {
      for (const timeline of running) {
        timeline.kill();
      }

      running = [];
    },
    hurry: () => {
      for (const timeline of running) {
        timeline.timeScale(HURRY);
      }
    },
  };
};
