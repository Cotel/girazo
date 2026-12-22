import * as Card from "@girazo/rules/card";
import * as Run from "@girazo/rules/run";
import { Array, Option } from "effect";

import * as CardArt from "../art/card-art.ts";
import * as Catalogs from "../language/catalogs.ts";
import type * as View from "../view.ts";
import { byId, dialogById, element } from "./element.ts";
import * as Icons from "./icons.ts";

const { cards, progress } = Catalogs.words;

const goalsOf = (run: Run.Run) =>
  Array.map(Run.goals, (goal, index) => {
    const number = index + 1;
    const item = element("li", number < run.number ? "past" : "", `${goal}`);

    if (number === run.number) {
      item.setAttribute("aria-current", "step");
    }

    return item;
  });

/** Sorted by kind, not by turn: the order they will come out in is secret. */
const pileOf = ({ round }: Run.Run) =>
  Array.map(
    Array.filter(Card.KindSchema.literals, (kind) =>
      Array.contains(round.drawPile, kind)
    ),
    (kind, index) => {
      const copies = Array.filter(
        round.drawPile,
        (other) => other === kind
      ).length;

      const card = element(
        "span",
        "printed stamp",
        CardArt.print(kind, { index, maybeFace: Option.none() })
      );

      card.style.rotate = `${CardArt.tiltOf(index)}rad`;
      card.role = "img";
      card.ariaLabel =
        copies > 1
          ? progress.copies(copies, cards.names[kind])
          : cards.names[kind];

      const count = element("b", "", copies > 1 ? `×${copies}` : "");

      count.ariaHidden = "true";

      return element("li", "", card, count);
    }
  );

/** The round and the deck, which are only looked up now and then. */
export const make = () => {
  const dialog = dialogById("progress");
  const opener = byId("progress-open");

  let maybeRun: Option.Option<Run.Run> = Option.none();

  const open = (run: Run.Run) => {
    const title = element("h2", "", progress.title(run.number));
    const close = element("button", "primary", progress.back);
    const left = run.round.drawPile.length;

    title.id = "progress-title";
    close.type = "button";
    close.addEventListener("click", () => {
      dialog.close();
    });
    dialog.replaceChildren(
      title,
      element("h3", "", progress.goals),
      element("ol", "goals", ...goalsOf(run)),
      element("h3", "", progress.deck(left)),
      element("ul", "pile", ...pileOf(run)),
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
