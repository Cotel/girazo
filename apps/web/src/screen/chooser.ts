import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Run from "@girazo/rules/run";
import { Array, Data, Option, pipe } from "effect";

import * as CardArt from "../art/card-art.ts";
import * as CardText from "../art/card-text.ts";
import { line, sign } from "../art/piece.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as View from "../view.ts";
import * as ActionButton from "./action-button.ts";
import { dialogById, element, pieces, ruled } from "./element.ts";
import * as Icons from "./icons.ts";

const { cases } = View.IntentSchema;

const { cards, chooser, progress, state } = Catalogs.words;

const PHONE_WIDTH = 700;

/** The marked card, offered or from the deck, by its place in the row. */
type Pick = Data.TaggedEnum<{
  Offered: { readonly index: number; readonly kind: Card.Reward };
  Owned: { readonly index: number; readonly kind: Card.Kind };
}>;

const Picked = Data.taggedEnum<Pick>();

const isPicked = (maybePick: Option.Option<Pick>, pick: Pick) =>
  Option.exists(
    maybePick,
    ({ _tag, index }) => _tag === pick._tag && index === pick.index
  );

const actionFor = (
  run: Run.Run,
  maybePick: Option.Option<Pick>
): ActionButton.Action =>
  Option.match(maybePick, {
    onNone: () => ({
      intent: cases.StepsBack.make({}),
      isReady: false,
      text: chooser.chooseCard,
    }),
    onSome: Picked.$match({
      Offered: ({ kind }): ActionButton.Action => ({
        intent: cases.AddsCard.make({ kind }),
        isReady: true,
        text: chooser.add(cards.names[kind]),
      }),
      Owned: ({ kind }): ActionButton.Action => ({
        intent: cases.RemovesCard.make({ kind }),
        isReady: Run.canRemove(run),
        text: Run.canRemove(run)
          ? chooser.remove(cards.names[kind])
          : chooser.chooseOneToAdd,
      }),
    }),
  });

/** The full text of the marked card, which does not fit on the small one. */
const detailOf = (kind: Card.Kind): readonly Node[] => {
  const clauses = CardText.clauses(kind, Activation.printedTerms(kind));

  const gain = Array.join(cards.gains[kind] ?? [], " ");

  const rules = Array.isReadonlyArrayEmpty(clauses)
    ? [
        element(
          "p",
          "line",
          ...ruled(
            `${state.whenTilted} ${gain}`,
            element(
              "span",
              "",
              ...pieces(line`${sign("Turn")}:`),
              element("span", "effect", gain)
            )
          )
        ),
      ]
    : Array.map(clauses, ({ cost, effect, spoken }) =>
        element(
          "p",
          "line",
          ...ruled(
            spoken,
            element(
              "span",
              "",
              ...pieces(cost),
              element("span", "effect", effect)
            )
          )
        )
      );

  const note = cards.notes[kind];

  return [
    element("h3", "", cards.names[kind]),
    ...rules,
    ...(note === "" ? [] : [element("p", "soft", note)]),
  ];
};

/** On phones they are as small as on the table, so they use the large text. */
const printedFace = (kind: Card.Kind) =>
  CardText.face(
    kind,
    Activation.printedTerms(kind),
    globalThis.innerWidth < PHONE_WIDTH
  );

/** Between rounds: add one of the cards offered or remove one from the deck. */
export const make = ({
  ask,
  openProgress,
  setTableVisible,
}: {
  ask: ActionButton.Ask;
  openProgress: () => void;
  setTableVisible: (isVisible: boolean) => void;
}) => {
  const node = dialogById("choice");
  const confirm = ActionButton.make("primary", ask);

  const heading = element("div", "ink-panel heading");
  // The dialog covers the one in the header.
  const opener = element("button", "opener", Icons.draw("Progress"));
  const offered = element("div", "offer");
  const ownedTitle = element("h3", "");
  const owned = element("div", "own");
  const detail = element("div", "detail");
  const footer = element("div", "ink-panel footer", detail, confirm.node);

  opener.type = "button";
  opener.ariaHasPopup = "dialog";
  opener.ariaLabel = progress.open;
  opener.title = progress.open;
  opener.addEventListener("click", openProgress);
  detail.setAttribute("role", "status");
  node.append(
    heading,
    element("h3", "", chooser.addTitle),
    offered,
    ownedTitle,
    owned,
    footer
  );

  // You have to choose to go on: Escape cannot leave the game halfway.
  node.addEventListener("cancel", (event) => {
    event.preventDefault();
  });

  let buttons: readonly (readonly [Pick, HTMLButtonElement])[] = [];

  const mark = (run: Run.Run, maybePick: Option.Option<Pick>) => {
    for (const [pick, button] of buttons) {
      button.setAttribute("aria-pressed", `${isPicked(maybePick, pick)}`);
    }

    confirm.show(Option.some(actionFor(run, maybePick)));
    detail.replaceChildren(
      ...Option.match(maybePick, {
        onNone: () => [element("p", "soft", chooser.hint)],
        onSome: ({ kind }) => detailOf(kind),
      })
    );
  };

  const makeCard = (run: Run.Run, pick: Pick) => {
    const isOffered = Picked.$is("Offered")(pick);

    const button = element(
      "button",
      isOffered ? "printed" : "printed stamp",
      CardArt.print(pick.kind, {
        index: pick.index,
        maybeFace: isOffered
          ? Option.some(printedFace(pick.kind))
          : Option.none(),
      })
    );

    button.type = "button";
    button.style.rotate = `${CardArt.tiltOf(pick.index)}rad`;
    button.setAttribute("aria-label", cards.names[pick.kind]);
    button.addEventListener("click", () => {
      mark(run, Option.some(pick));
    });

    return [pick, button] as const;
  };

  const fill = (run: Run.Run, offer: readonly Card.Reward[]) => {
    const { deck, number, round } = run;
    const size = deck.length;

    const toAdd = Array.map(offer, (kind, index) =>
      makeCard(run, Picked.Offered({ index, kind }))
    );

    const toRemove = Array.map(deck, (kind, index) =>
      makeCard(run, Picked.Owned({ index, kind }))
    );

    buttons = [...toAdd, ...toRemove];
    offered.replaceChildren(...Array.map(toAdd, ([, button]) => button));
    owned.replaceChildren(...Array.map(toRemove, ([, button]) => button));

    const title = element("h2", "", chooser.beaten(number, round.points));

    title.id = "choice-title";
    title.tabIndex = -1;
    heading.replaceChildren(
      title,
      element(
        "p",
        "",
        chooser.next({
          canRemove: Run.canRemove(run),
          goal: Run.goals[number] ?? 0,
          round: number + 1,
        })
      ),
      opener
    );
    ownedTitle.textContent = Run.canRemove(run)
      ? chooser.removeTitle
      : chooser.smallestDeck(size);
    mark(run, Option.none());
  };

  return {
    close: () => {
      node.close();
      document.body.classList.remove("choosing");
      setTableVisible(true);
    },
    open: (run: Run.Run) => {
      pipe(
        Option.liftPredicate(run.stage, Run.StageSchema.guards.Choosing),
        Option.map(({ offer }) => {
          fill(run, offer);
          document.body.classList.add("choosing");
          setTableVisible(false);

          if (!node.open) {
            node.showModal();
          }

          // Otherwise focus lands on the first card, which then looks already
          // chosen.
          node.querySelector("h2")?.focus();

          node.scrollTop = 0;

          return node;
        })
      );
    },
  };
};

export type Chooser = ReturnType<typeof make>;
