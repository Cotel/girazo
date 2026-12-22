import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Array, Equivalence, Option } from "effect";

import * as CardText from "../art/card-text.ts";
import * as Selection from "../selection.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import { element } from "./element.ts";
import type { Table } from "./table.ts";
import type { Viewer } from "./viewer.ts";

type Ask = (intent: View.Intent) => void;

const { cases } = View.IntentSchema;

const sameOrder = Array.makeEquivalence(Equivalence.strictEqual<Card.Id>());

const UPRIGHT_WIDTH = 0.714;

const LONG_PRESS_MS = 380;

const effectsOf = (round: Round.Round, card: Card.Card) => {
  const terms = Activation.terms(round, card);

  const spoken = Array.map(
    CardText.clauses(card.kind, terms),
    ({ cost, effect, maybeObstacle }) => {
      const reason = Option.match(maybeObstacle, {
        onNone: () => "",
        onSome: (obstacle) =>
          ` Opción no disponible. ${Words.obstacle(card.kind, obstacle)}.`,
      });

      return `${CardText.speak(cost)} ${effect}${reason}`;
    }
  );

  const gains = CardText.gains[card.kind];

  const note =
    card.kind === "Eye"
      ? "Si está de pie al acabar el turno, suma 3 puntos."
      : CardText.notes[card.kind];

  return [
    ...(gains ? ["Al girarla:", ...gains] : []),
    Array.join(spoken, " O bien, "),
    note,
    ...(Card.hasTargets(card.kind)
      ? ["También puedes girarla sin aplicar el efecto."]
      : []),
    ...(card.isClone ? [Words.clone] : []),
  ];
};

const selectionOf = (attention: Selection.Attention, card: Card.Card) => {
  if (!Selection.isAttending.Choosing(attention)) {
    return "";
  }

  const { plan } = attention;

  if (Array.contains(plan.payWith, card.id)) {
    return "Elegida para pagar.";
  }

  return Array.contains(plan.targets, card.id) ? "Elegida." : "";
};

const describe = (
  round: Round.Round,
  card: Card.Card,
  attention: Selection.Attention
) => {
  const restriction = Words.explainCloning(round, card, attention)
    ? Words.cannotCloneButterfly
    : "";

  const pose = card.upright ? "de pie" : "girada";

  const frozen = Card.isFrozen(card, round.turn)
    ? Words.frozenUntil(round, card)
    : "";

  return `${Words.names[card.kind]}, ${pose}. ${restriction} ${frozen} ${selectionOf(attention, card)} ${Array.join(effectsOf(round, card), " ")}`.trim();
};

/**
 * Cada carta lleva encima un botón transparente: así ratón, dedo, teclado y
 * lector de pantalla entran por el mismo sitio y PixiJS solo dibuja.
 */
export const make = ({
  ask,
  host,
  onLook,
  table,
  viewer,
}: {
  ask: Ask;
  host: HTMLElement;
  onLook: (card: Card.Id) => void;
  table: Table;
  viewer: Viewer;
}) => {
  let buttons: ReadonlyMap<Card.Id, HTMLButtonElement> = new Map();
  let shown: Round.Round | null = null;
  let isChoosing = false;

  const makeButton = (card: Card.Id) => {
    const button = element("button", "hand");

    let pressTimer: ReturnType<typeof setTimeout> | undefined;
    let isLongPress = false;
    let isTouch = false;

    const lift = () => {
      table.viewOf(card)?.press(false);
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
      table.viewOf(card)?.press(true);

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
      onLook(card);
      table.viewOf(card)?.hover(true);
      viewer.pass(Option.some(card));
    };

    const leave = () => {
      table.viewOf(card)?.hover(false);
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

    for (const { id, upright: isUpright } of round.table) {
      const { size, x, y } = table.slotOf(id);
      const width = isUpright ? size * UPRIGHT_WIDTH : size;
      const height = isUpright ? size : size * UPRIGHT_WIDTH;

      Object.assign(buttons.get(id)?.style ?? {}, {
        height: `${height}px`,
        left: `${x - left - width / 2}px`,
        top: `${y - top - height / 2}px`,
        width: `${width}px`,
      });
    }
  };

  /** Los botones siguen el orden de la mesa, que es el del tabulador. */
  const syncButtons = (ids: readonly Card.Id[]) => {
    if (sameOrder([...buttons.keys()], ids)) {
      return;
    }

    const { activeElement } = document;

    buttons = new Map(
      Array.map(ids, (id) => [id, buttons.get(id) ?? makeButton(id)])
    );
    host.replaceChildren(...buttons.values());

    // Recolocar un botón le quita el foco.
    if (activeElement instanceof HTMLElement && host.contains(activeElement)) {
      activeElement.focus();
    }
  };

  const ordered = () => [...buttons.values()];

  return {
    focusAt: (index: number) => {
      ordered()[index]?.focus();
    },
    focusCard: (id: Card.Id) => {
      buttons.get(id)?.focus();
    },
    focusNear: (from: number, step: number) => {
      const all = ordered();

      all[(from + step + all.length) % all.length]?.focus();
    },
    focused: () =>
      Array.findFirstIndex(
        ordered(),
        (button) => button === document.activeElement
      ),
    place,
    render: ({ attention, session }: View.View) => {
      const { round } = session.run;

      shown = round;
      isChoosing = Selection.isAttending.Choosing(attention);
      syncButtons(Array.map(round.table, ({ id }) => id));

      for (const card of round.table) {
        buttons
          .get(card.id)
          ?.setAttribute("aria-label", describe(round, card, attention));
      }

      place();
    },
  };
};

export type Hands = ReturnType<typeof make>;
