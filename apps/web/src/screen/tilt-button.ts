import { Option } from "effect";

import * as Catalogs from "../language/catalogs.ts";
import * as Selection from "../selection.ts";
import * as View from "../view.ts";
import * as ActionButton from "./action-button.ts";
import { byId } from "./element.ts";

const { cases } = View.IntentSchema;

const { words } = Catalogs;

/** While its cards are being chosen, a card can still be tilted and no more. */
export const make = (ask: ActionButton.Ask) => {
  const { node, show } = ActionButton.make("plain", ask);

  node.id = "tilt";
  // Tab goes from the cards to here, and then to cancel and confirm.
  byId("actions").before(node);

  return {
    hasFocus: () => node === document.activeElement,
    render: ({ attention, session }: View.View) => {
      show(
        Option.map(
          Selection.justTilting(session.run.round, attention),
          (card) => ({
            intent: cases.TiltsCard.make({ card }),
            isReady: true,
            text: words.acts.justTilt,
          })
        )
      );
    },
  };
};

export type TiltButton = ReturnType<typeof make>;
