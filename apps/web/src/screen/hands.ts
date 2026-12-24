import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Array, Equivalence, Option } from "effect";

import * as Catalogs from "../language/catalogs.ts";
import * as Selection from "../selection.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import { element } from "./element.ts";
import * as Gaze from "./gaze.ts";
import * as Spoken from "./spoken.ts";
import type { Table } from "./table.ts";
import type { Viewer } from "./viewer.ts";

type Ask = (intent: View.Intent) => void;

const { cases } = View.IntentSchema;

const { words } = Catalogs;

const { cards, state } = words;

const sameOrder = Array.makeEquivalence(Equivalence.strictEqual<Card.Id>());

const UPRIGHT_WIDTH = 0.714;

const effectsOf = (round: Round.Round, card: Card.Card) => {
  const terms = Activation.terms(round, card);

  return [
    ...Spoken.rulesOf(card.kind, terms),
    ...(Array.isReadonlyArrayNonEmpty(terms.choices) &&
    card.kind !== "Wind" &&
    !Card.isHeldUpright(card, round.turn)
      ? [state.mayJustTilt]
      : []),
    ...(card.isEphemeral ? [cards.ephemeral] : []),
  ];
};

const selectionOf = (attention: Selection.Attention, card: Card.Card) => {
  if (!Selection.isAttending.Choosing(attention)) {
    return "";
  }

  const { plan } = attention;

  const isTarget = Array.contains(plan.targets, card.id);

  if (Array.contains(plan.payWith, card.id)) {
    return isTarget ? state.chosenToPayForItself : state.chosenToPay;
  }

  return isTarget ? state.chosen : "";
};

const describe = (
  round: Round.Round,
  card: Card.Card,
  attention: Selection.Attention
) =>
  Array.join(
    Array.filter(
      [
        state.named(cards.names[card.kind], card.upright),
        Words.explainCloning(round, card, attention)
          ? state.cannotCloneButterfly
          : "",
        Words.held(words, card, round.turn),
        selectionOf(attention, card),
        ...effectsOf(round, card),
      ],
      (sentence) => sentence !== ""
    ),
    " "
  );

/**
 * Every card has a transparent button on top, so mouse, touch, keyboard and
 * screen readers share one way in and PixiJS only draws.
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

    let isTouch = false;

    const { wasLongPress } = Gaze.watch(button, {
      // While choosing cards, a tap chooses and a long press shows them.
      canHold: () => isChoosing,
      hold: () => {
        viewer.pass(Option.some(card));
      },
      leave: () => {
        table.viewOf(card)?.hover(false);
        viewer.pass(Option.none());
      },
      look: () => {
        onLook(card);
        table.viewOf(card)?.hover(true);
        viewer.pass(Option.some(card));
      },
    });

    const lift = () => {
      table.viewOf(card)?.press(false);
    };

    button.type = "button";
    button.addEventListener("click", ({ detail }) => {
      if (detail > 0 && wasLongPress()) {
        return;
      }

      // The copy steps aside to show the card tilting.
      viewer.pass(Option.none());

      // With the keyboard (detail 0) the copy was already in view on focus.
      ask(
        cases.TapsCard.make({
          card,
          reach: isTouch && detail > 0 ? "LookFirst" : "Direct",
        })
      );
    });
    button.addEventListener("pointerdown", ({ pointerType }) => {
      isTouch = pointerType !== "mouse";
      table.viewOf(card)?.press(true);
    });
    button.addEventListener("pointerup", lift);
    button.addEventListener("pointercancel", lift);
    button.addEventListener("pointerleave", lift);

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

  /** The buttons follow the order of the table, which is the tab order. */
  const syncButtons = (ids: readonly Card.Id[]) => {
    if (sameOrder([...buttons.keys()], ids)) {
      return;
    }

    const { activeElement } = document;

    buttons = new Map(
      Array.map(ids, (id) => [id, buttons.get(id) ?? makeButton(id)])
    );
    host.replaceChildren(...buttons.values());

    // Moving a button in the page takes its focus away.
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
