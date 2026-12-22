import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Array, Option } from "effect";

import * as View from "../view.ts";
import * as Words from "../words.ts";
import type { Hud } from "./hud.ts";
import { element } from "./legend.ts";
import type { Table } from "./table.ts";

type Ask = (intent: View.Intent) => void;

const { cases } = View.IntentSchema;

const UPRIGHT_WIDTH = 0.714;

const LONG_PRESS_MS = 380;

const describe = (round: Round.Round, card: Card.Card) => {
  const pose = card.upright ? "de pie" : "girada";

  const blocked = Card.isBlocked(card, round.turn) ? ", bloqueada" : "";

  return `${Words.names[card.kind]}, ${pose}${blocked}. ${Words.effects[card.kind]}`;
};

/**
 * Cada carta lleva encima un botón transparente: así ratón, dedo, teclado y
 * lector de pantalla entran por el mismo sitio y PixiJS solo dibuja.
 */
export const make = ({
  ask,
  host,
  hud,
  table,
}: {
  ask: Ask;
  host: HTMLElement;
  hud: Hud;
  table: Table;
}) => {
  let buttons: readonly HTMLButtonElement[] = [];
  let shown: Round.Round | null = null;

  const makeButton = (index: number) => {
    const button = element("button", "hand");
    const card = Card.IdSchema.make(index);

    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    let isLongPress = false;

    const lift = () => {
      table.viewAt(index)?.press(false);
      globalThis.clearTimeout(pressTimer);
    };

    button.type = "button";
    button.addEventListener("click", () => {
      if (isLongPress) {
        isLongPress = false;

        return;
      }

      ask(cases.TapsCard.make({ card }));
    });
    button.addEventListener("pointerdown", (event) => {
      isLongPress = false;
      table.viewAt(index)?.press(true);

      if (event.pointerType === "touch") {
        hud.peek(Option.some(card));
        // Mantener el dedo enseña la carta sin girarla.
        pressTimer = globalThis.setTimeout(() => {
          isLongPress = true;
          table.viewAt(index)?.press(false);
        }, LONG_PRESS_MS);
      }
    });
    button.addEventListener("pointerup", lift);
    button.addEventListener("pointercancel", lift);
    button.addEventListener("pointerleave", lift);
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });

    const look = () => {
      table.viewAt(index)?.hover(true);
      hud.peek(Option.some(card));
    };

    const leave = () => {
      table.viewAt(index)?.hover(false);
      hud.peek(Option.none());
    };

    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") {
        look();
      }
    });
    button.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "touch") {
        leave();
      }
    });
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible")) {
        look();
      }
    });
    button.addEventListener("blur", leave);

    return button;
  };

  const place = () => {
    const round = shown;

    if (round === null) {
      return;
    }

    const { left, top } = host.getBoundingClientRect();

    for (const [index, button] of buttons.entries()) {
      const { size, x, y } = table.slotAt(index);
      const isUpright = round.table[index]?.upright ?? true;
      const width = isUpright ? size * UPRIGHT_WIDTH : size;
      const height = isUpright ? size : size * UPRIGHT_WIDTH;

      Object.assign(button.style, {
        height: `${height}px`,
        left: `${x - left - width / 2}px`,
        top: `${y - top - height / 2}px`,
        width: `${width}px`,
      });
    }
  };

  return {
    focusNear: (from: number, step: number) => {
      const next = (from + step + buttons.length) % buttons.length;

      buttons[next]?.focus();
    },
    focused: () =>
      Array.findFirstIndex(
        buttons,
        (button) => button === document.activeElement
      ),
    place,
    render: ({ session: { round } }: View.View) => {
      shown = round;

      if (buttons.length !== round.table.length) {
        for (const extra of Array.drop(buttons, round.table.length)) {
          extra.remove();
        }

        const kept = Array.take(buttons, round.table.length);

        const added = Array.map(
          Array.drop(round.table, kept.length),
          ({ id }) => makeButton(id)
        );

        host.append(...added);
        buttons = [...kept, ...added];
      }

      for (const [index, card] of round.table.entries()) {
        buttons[index]?.setAttribute("aria-label", describe(round, card));
      }

      place();
    },
  };
};

export type Hands = ReturnType<typeof make>;
