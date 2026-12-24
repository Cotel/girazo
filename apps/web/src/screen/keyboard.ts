import { Option } from "effect";

import * as View from "../view.ts";
import type { Hands } from "./hands.ts";

const { cases } = View.IntentSchema;

const steps = new Map([
  ["ArrowDown", 1],
  ["ArrowLeft", -1],
  ["ArrowRight", 1],
  ["ArrowUp", -1],
]);

const intents = new Map<string, View.Intent>([
  ["escape", cases.StepsBack.make({})],
  ["t", cases.EndsTurn.make({})],
  ["z", cases.Undoes.make({})],
]);

export const listen = ({
  ask,
  hands,
}: {
  ask: (intent: View.Intent) => void;
  hands: Pick<Hands, "focusAt" | "focusNear" | "focused">;
}) => {
  globalThis.addEventListener("keydown", (event) => {
    // Holding Enter must not chain card, option and confirm.
    if (event.repeat && event.key === "Enter") {
      event.preventDefault();
    }

    const isOnDialog = document.querySelector("dialog[open]") !== null;

    if (isOnDialog || event.repeat || event.altKey) {
      return;
    }

    const step = steps.get(event.key);

    if (step !== undefined) {
      event.preventDefault();
      hands.focusNear(
        Option.getOrElse(hands.focused(), () => (step > 0 ? -1 : 0)),
        step
      );

      return;
    }

    if (/^[1-9]$/u.test(event.key)) {
      hands.focusAt(Number(event.key) - 1);

      return;
    }

    const intent = intents.get(event.key.toLowerCase());

    if (intent !== undefined) {
      ask(intent);
    }
  });
};
