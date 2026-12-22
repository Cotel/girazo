import * as Card from "@girazo/rules/card";
import * as Run from "@girazo/rules/run";
import { Array, Option } from "effect";

import * as CardArt from "../art/card-art.ts";
import * as Ending from "../ending.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as View from "../view.ts";
import * as ActionButton from "./action-button.ts";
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

const canGiveUp = ({ maybeLesson, session }: View.View) =>
  Option.isNone(maybeLesson) && !Ending.isOver(session.run.stage);

/** Between rounds the pile is what the last one left, and says nothing. */
const deckOf = (run: Run.Run) =>
  Run.StageSchema.guards.Choosing(run.stage)
    ? []
    : [
        element("h3", "", progress.deck(run.round.drawPile.length)),
        element("ul", "pile", ...pileOf(run)),
      ];

const titled = (text: string) => {
  const title = element("h2", "", text);

  title.id = "progress-title";

  return title;
};

/** The round and the deck, which are only looked up now and then. */
export const make = (ask: ActionButton.Ask) => {
  const dialog = dialogById("progress");
  const opener = byId("progress-open");

  let maybeView: Option.Option<View.View> = Option.none();

  const backButton = () => {
    const back = element("button", "primary", progress.back);

    back.type = "button";
    back.addEventListener("click", () => {
      dialog.close();
    });

    return back;
  };

  const confirmGivingUp = () => {
    const back = backButton();
    const warning = element("p", "", progress.giveUpWarning);

    // New each time: it ignores the second tap of a double one.
    const confirm = ActionButton.make("plain", ask);

    warning.id = "progress-warning";
    back.setAttribute("aria-describedby", warning.id);
    confirm.show(
      Option.some({
        intent: View.IntentSchema.cases.GivesUp.make({}),
        isReady: true,
        text: progress.giveUp,
      })
    );
    dialog.replaceChildren(
      titled(progress.giveUpTitle),
      warning,
      element("div", "buttons", confirm.node, back)
    );
    back.focus();
  };

  const giveUpButton = () => {
    const button = element("button", "plain", progress.giveUp);

    button.type = "button";
    button.addEventListener("click", confirmGivingUp);

    return button;
  };

  const show = (view: View.View) => {
    const { run } = view.session;
    const back = backButton();

    dialog.replaceChildren(
      titled(progress.title(run.number)),
      element("h3", "", progress.goals),
      element("ol", "goals", ...goalsOf(run)),
      ...deckOf(run),
      element(
        "div",
        "buttons",
        ...(canGiveUp(view) ? [giveUpButton()] : []),
        back
      )
    );
    dialog.showModal();
    back.focus();
  };

  const open = () => {
    Option.map(maybeView, show);
  };

  opener.append(Icons.draw("Progress"));
  opener.addEventListener("click", open);

  return {
    open,
    render: (view: View.View) => {
      maybeView = Option.some(view);

      if (Ending.isOver(view.session.run.stage)) {
        dialog.close();
      }
    },
  };
};
