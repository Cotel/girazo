import { Option } from "effect";

import type * as View from "../view.ts";
import { element, price } from "./element.ts";
import * as Icons from "./icons.ts";

export type Ask = (intent: View.Intent) => void;

export interface Action {
  /** The points it is paid with, beside the text. */
  readonly cost?: number | undefined;
  /** Shown instead of the text, which stays as the accessible name. */
  readonly icon?: Icons.Icon | undefined;
  readonly intent: View.Intent;
  readonly isReady: boolean;
  /** A drawing before the text. */
  readonly mark?: Icons.Icon | undefined;
  /** The accessible name, when the text alone does not say enough. */
  readonly spoken?: string | undefined;
  readonly text: string;
}

/** An accidental second tap must not press the button that just changed. */
const SETTLE_MS = 350;

const faceOf = ({
  cost,
  icon,
  mark,
  text,
}: Action): readonly (Node | string)[] => [
  ...(mark === undefined ? [] : [Icons.draw(mark)]),
  icon === undefined ? text : Icons.draw(icon),
  ...(cost === undefined ? [] : [price(cost)]),
];

const nameOf = ({ icon, spoken, text }: Action) =>
  spoken ?? (icon === undefined ? null : text);

/** A button whose text and effect change with the game. */
export const make = (className: string, ask: Ask) => {
  const node = element("button", className);

  let current: Action | null = null;
  let changedAt = 0;

  node.type = "button";
  node.addEventListener("click", ({ timeStamp }) => {
    // When it was pressed: a busy page may only hear of it much later.
    const isSettled = timeStamp - changedAt > SETTLE_MS;

    if (current?.isReady === true && isSettled) {
      ask(current.intent);
    }
  });

  // Held down, Enter would press again whatever the button says next.
  node.addEventListener("keydown", (event) => {
    if (event.repeat && event.key === "Enter") {
      event.preventDefault();
    }
  });

  return {
    node,
    show: (maybeAction: Option.Option<Action>) => {
      const next = Option.getOrNull(maybeAction);

      node.hidden = next === null;

      if (next !== null) {
        if (
          current?.intent._tag !== next.intent._tag ||
          current.cost !== next.cost
        ) {
          changedAt = performance.now();
        }

        node.replaceChildren(...faceOf(next));
        node.title = nameOf(next) ?? "";
        node.ariaLabel = nameOf(next);
        node.setAttribute("aria-disabled", `${!next.isReady}`);
      }

      current = next;
    },
  };
};
