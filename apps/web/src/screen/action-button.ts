import { Option } from "effect";

import type * as View from "../view.ts";
import { element } from "./element.ts";
import * as Icons from "./icons.ts";

export type Ask = (intent: View.Intent) => void;

export interface Action {
  /** Shown instead of the text, which stays as the accessible name. */
  readonly icon?: Icons.Icon | undefined;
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

        node.replaceChildren(
          next.icon === undefined ? next.text : Icons.draw(next.icon)
        );
        node.title = next.icon === undefined ? "" : next.text;
        node.ariaLabel = next.icon === undefined ? null : next.text;
        node.setAttribute("aria-disabled", `${!next.isReady}`);
      }

      current = next;
    },
  };
};
