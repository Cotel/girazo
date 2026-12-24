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
  /**
   * How long it stays off each time it is shown. For what cannot be undone and
   * appears where something else has just been pressed.
   */
  readonly restMs?: number | undefined;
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
  let timer: ReturnType<typeof setTimeout> | undefined;

  const showReady = (isReady: boolean) => {
    node.setAttribute("aria-disabled", `${!isReady}`);
  };

  node.type = "button";
  node.addEventListener("click", ({ timeStamp }) => {
    // When it was pressed: a busy page may only hear of it much later.
    const isSettled = timeStamp - changedAt > (current?.restMs ?? SETTLE_MS);

    if (current?.isReady === true && isSettled) {
      ask(current.intent);
    }
  });

  return {
    node,
    show: (maybeAction: Option.Option<Action>) => {
      const next = Option.getOrNull(maybeAction);

      node.hidden = next === null;
      globalThis.clearTimeout(timer);

      if (next !== null) {
        const { isReady, restMs } = next;

        if (
          restMs !== undefined ||
          current?.intent._tag !== next.intent._tag ||
          current.cost !== next.cost
        ) {
          changedAt = performance.now();
        }

        node.replaceChildren(...faceOf(next));
        node.title = nameOf(next) ?? "";
        node.ariaLabel = nameOf(next);
        showReady(isReady && restMs === undefined);

        if (restMs !== undefined) {
          timer = globalThis.setTimeout(() => {
            showReady(isReady);
          }, restMs);
        }
      }

      current = next;
    },
  };
};

export type ActionButton = ReturnType<typeof make>;
