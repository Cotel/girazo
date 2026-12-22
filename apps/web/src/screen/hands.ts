import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Array, Option } from "effect";

import * as CardText from "../art/card-text.ts";
import * as Selection from "../selection.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import { element } from "./element.ts";
import type { Table } from "./table.ts";
import type { Viewer } from "./viewer.ts";

type Ask = (intent: View.Intent) => void;

const { cases } = View.IntentSchema;

const UPRIGHT_WIDTH = 0.714;

const LONG_PRESS_MS = 380;

const effectsOf = (round: Round.Round, card: Card.Card) => {
  const clauses = Array.map(Activation.choices(round, card), (choice) => {
    const { cost, effect } = CardText.clause(choice);

    const reason = Option.match(choice.maybeObstacle, {
      onNone: () => "",
      onSome: (obstacle) => ` No se puede: ${Words.obstacle(obstacle)}.`,
    });

    return `${CardText.speak(cost)} ${effect}${reason}`;
  });

  return [...CardText.gains[card.kind], ...clauses, CardText.notes[card.kind]];
};

const describe = (round: Round.Round, card: Card.Card) => {
  const pose = card.upright ? "de pie" : "girada";

  const blocked = Card.isBlocked(card, round.turn) ? ", bloqueada" : "";

  return `${Words.names[card.kind]}, ${pose}${blocked}. ${Array.join(effectsOf(round, card), " ")}`.trim();
};

/**
 * Cada carta lleva encima un botón transparente: así ratón, dedo, teclado y
 * lector de pantalla entran por el mismo sitio y PixiJS solo dibuja.
 */
export const make = ({
  ask,
  host,
  table,
  viewer,
}: {
  ask: Ask;
  host: HTMLElement;
  table: Table;
  viewer: Viewer;
}) => {
  let buttons: readonly HTMLButtonElement[] = [];
  let shown: Round.Round | null = null;
  let isChoosing = false;

  const makeButton = (index: number) => {
    const button = element("button", "hand");
    const card = Card.IdSchema.make(index);

    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    let isLongPress = false;
    let isTouch = false;

    const lift = () => {
      table.viewAt(index)?.press(false);
      globalThis.clearTimeout(pressTimer);

      if (isTouch) {
        viewer.pass(Option.none());
      }
    };

    button.type = "button";
    button.addEventListener("click", ({ detail }) => {
      if (isLongPress) {
        isLongPress = false;

        return;
      }

      // La copia se aparta para ver cómo gira la carta.
      viewer.pass(Option.none());

      // Con teclado (detail 0) la copia ya estaba a la vista al enfocar.
      ask(
        cases.TapsCard.make({
          card,
          reach: isTouch && detail > 0 ? "LookFirst" : "Direct",
        })
      );
    });
    button.addEventListener("pointerdown", (event) => {
      isLongPress = false;
      isTouch = event.pointerType !== "mouse";
      table.viewAt(index)?.press(true);

      // Al elegir cartas, tocar elige; mantener el dedo las enseña.
      if (isTouch && isChoosing) {
        pressTimer = globalThis.setTimeout(() => {
          isLongPress = true;
          viewer.pass(Option.some(card));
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
      viewer.pass(Option.some(card));
    };

    const leave = () => {
      table.viewAt(index)?.hover(false);
      viewer.pass(Option.none());
    };

    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") {
        look();
      }
    });
    button.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") {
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
    focusCard: (index: number) => {
      buttons[index]?.focus();
    },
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
    render: ({ attention, session: { round } }: View.View) => {
      shown = round;
      isChoosing = Selection.isAttending.Choosing(attention);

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
