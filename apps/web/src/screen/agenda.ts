import { Array } from "effect";
import { gsap } from "gsap";

export interface Entry {
  readonly act: () => void;
  readonly at: number;
}

/** When moves are chained, what is left of the last one hurries up. */
export const HURRY = 2.4;

/** What has yet to happen on the table. Nobody waits for it to finish. */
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
    /** On undo, whatever was still to come no longer happened. */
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
