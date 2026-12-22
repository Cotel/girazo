import { Option } from "effect";

import type * as View from "../view.ts";
import { element } from "./element.ts";

export type Ask = (intent: View.Intent) => void;

export interface Action {
  readonly intent: View.Intent;
  readonly isReady: boolean;
  readonly text: string;
}

/** Un segundo toque sin querer no debe pulsar el botón que acaba de cambiar. */
const SETTLE_MS = 350;

/** Un botón cuyo texto y efecto cambian con la partida. */
export const make = (className: string, ask: Ask) => {
  const node = element("button", className);

  let current: Action | null = null;
  let changedAt = 0;

  node.type = "button";
  node.addEventListener("click", () => {
    const isSettled = performance.now() - changedAt > SETTLE_MS;

    if (current?.isReady === true && isSettled) {
      ask(current.intent);
    }
  });

  return {
    node,
    show: (maybeAction: Option.Option<Action>) => {
      const next = Option.getOrNull(maybeAction);

      node.hidden = next === null;

      if (next !== null) {
        if (current?.intent._tag !== next.intent._tag) {
          changedAt = performance.now();
        }

        node.textContent = next.text;
        node.setAttribute("aria-disabled", `${!next.isReady}`);
      }

      current = next;
    },
  };
};
