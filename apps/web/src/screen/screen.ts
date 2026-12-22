import type * as Card from "@girazo/rules/card";
import { Option } from "effect";

import * as Selection from "../selection.ts";
import type * as View from "../view.ts";
import * as Coach from "./coach.ts";
import { byId } from "./element.ts";
import * as Hands from "./hands.ts";
import * as Hud from "./hud.ts";
import * as Keyboard from "./keyboard.ts";
import * as Table from "./table.ts";
import * as Viewer from "./viewer.ts";

export const make = async (ask: (intent: View.Intent) => void) => {
  // El lienzo no espera a las letras por sí solo: sin esto, las cartas se
  // pintarían con otra. Si la letra falla, se juega con la del sistema.
  await Promise.allSettled([
    document.fonts.load('58px "Permanent Marker"'),
    document.fonts.load('600 58px "Rubik"'),
  ]);

  const host = byId("table");

  const table = await Table.make({
    area: () => host.getBoundingClientRect(),
    host: byId("ink"),
    scoreAt: () => byId("points").getBoundingClientRect(),
  });

  const hud = Hud.make({ ask, setTableVisible: table.setVisible });
  // Después de los demás: añade lo suyo a las ventanas que ya montaron.
  const coach = Coach.make(ask);
  const viewer = Viewer.make({ ask, slotOf: table.slotOf });
  const hands = Hands.make({ ask, host, table, viewer });

  Keyboard.listen({ ask, hands });

  new ResizeObserver(() => {
    globalThis.requestAnimationFrame(() => {
      table.relayout();
      hands.place();
    });
  }).observe(host);

  /** Con teclado, el foco sigue el camino: carta, opción, cartas, confirmar. */
  const guideFocus = (
    { attention, session }: View.View,
    wasInViewer: boolean
  ) => {
    const { round } = session.run;

    Selection.AttentionSchema.match(attention, {
      Choosing: ({ plan }) => {
        if (Option.isSome(Selection.readyMoves(round, attention))) {
          hud.focusPrimary();
        } else if (wasInViewer) {
          const [next] = Selection.candidates(round, plan);

          hands.focusCard(next ?? plan.source);
        }
      },
      Consulting: () => {
        viewer.focusFirst();
      },
      Idle: () => {
        if (wasInViewer) {
          Option.match(maybeConsulted, {
            onNone: () => {
              hands.focusAt(0);
            },
            onSome: hands.focusCard,
          });
        }
      },
    });
  };

  let maybeConsulted: Option.Option<Card.Id> = Option.none();

  return {
    render: (view: View.View) => {
      const wasInViewer = viewer.hasFocus();

      const isByKeyboard =
        document.activeElement?.matches(
          ".hand:focus-visible, #viewer :focus-visible"
        ) === true;

      table.render(view);
      hands.render(view);
      hud.render(view);
      coach.render(view);
      viewer.render(view);

      if (isByKeyboard) {
        guideFocus(view, wasInViewer);
      }

      maybeConsulted = Selection.isAttending.Consulting(view.attention)
        ? Option.some(view.attention.card)
        : Option.none();
    },
  };
};
