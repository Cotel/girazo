import * as Round from "@girazo/rules/round";
import { Option } from "effect";

import * as Selection from "../selection.ts";
import type * as View from "../view.ts";
import * as Hands from "./hands.ts";
import * as Hud from "./hud.ts";
import * as Keyboard from "./keyboard.ts";
import * as Table from "./table.ts";

const byId = (id: string) => {
  const found = document.querySelector<HTMLElement>(`#${id}`);

  if (found === null) {
    throw new Error(`Falta #${id} en index.html`);
  }

  return found;
};

export const make = async (ask: (intent: View.Intent) => void) => {
  // El lienzo no espera a las letras por sí solo: sin esto, las cartas se
  // pintarían con otra. Si la letra falla, se juega con la del sistema.
  await Promise.allSettled([document.fonts.load('58px "Permanent Marker"')]);

  const host = byId("table");
  const hud = Hud.make(ask);

  const table = await Table.make({
    area: () => host.getBoundingClientRect(),
    host: byId("ink"),
    scoreAt: hud.pointsBox,
  });

  const hands = Hands.make({ ask, host, hud, table });

  Keyboard.listen({ ask, hands });

  new ResizeObserver(() => {
    globalThis.requestAnimationFrame(() => {
      table.relayout();
      hands.place();
    });
  }).observe(host);

  return {
    openIntro: hud.openIntro,
    render: (view: View.View) => {
      const wasOnCard = Option.isSome(hands.focused());

      table.render(view);
      hands.render(view);
      hud.render(view);

      const isReady = Option.isSome(
        Selection.readyMove(view.session.round, view.selection)
      );

      const isStraightening = Round.PhaseSchema.guards.Straightening(
        view.session.round.phase
      );

      if (
        isReady &&
        isStraightening &&
        wasOnCard &&
        document.activeElement?.matches(":focus-visible") === true
      ) {
        hud.focusPrimary();
      }
    },
  };
};
