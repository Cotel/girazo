import * as Card from "@girazo/rules/card";
import * as Run from "@girazo/rules/run";
import { Array, Option } from "effect";

import type * as View from "../view.ts";
import { byId, dialogById, element, picture } from "./element.ts";
import * as Icons from "./icons.ts";

const goalsOf = (run: Run.Run) =>
  Array.map(Run.goals, (goal, index) => {
    const number = index + 1;
    const item = element("li", number < run.number ? "past" : "", `${goal}`);

    if (number === run.number) {
      item.setAttribute("aria-current", "step");
    }

    return item;
  });

/** Ordenadas por clase y no por turno: el orden en que saldrán no se sabe. */
const pileOf = ({ round }: Run.Run) =>
  Array.map(
    Array.filter(Card.KindSchema.literals, (kind) =>
      Array.contains(round.drawPile, kind)
    ),
    (kind) => {
      const copies = Array.filter(
        round.drawPile,
        (other) => other === kind
      ).length;

      return element("span", "", picture(kind), copies > 1 ? `x${copies}` : "");
    }
  );

/** La ronda y el mazo, que se consultan de vez en cuando. */
export const make = () => {
  const dialog = dialogById("progress");
  const opener = byId("progress-open");

  let maybeRun: Option.Option<Run.Run> = Option.none();

  const open = (run: Run.Run) => {
    const title = element("h2", "", `Ronda ${run.number} de ${Run.ROUNDS}`);
    const close = element("button", "primary", "Volver");
    const left = run.round.drawPile.length;

    title.id = "progress-title";
    close.type = "button";
    close.addEventListener("click", () => {
      dialog.close();
    });
    dialog.replaceChildren(
      title,
      element("h3", "", "Puntos que pide cada ronda"),
      element("ol", "goals", ...goalsOf(run)),
      element("h3", "", left === 0 ? "Mazo vacío" : `En el mazo: ${left}`),
      element("div", "pile", ...pileOf(run)),
      close
    );
    dialog.showModal();
  };

  opener.append(Icons.draw("Progress"));
  opener.addEventListener("click", () => {
    Option.map(maybeRun, open);
  });

  return {
    render: ({ session }: View.View) => {
      maybeRun = Option.some(session.run);
    },
  };
};
