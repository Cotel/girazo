import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import type * as Fate from "@girazo/rules/fate";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Data, Option, pipe } from "effect";

import * as CardArt from "../art/card-art.ts";
import * as CardText from "../art/card-text.ts";
import * as Change from "../change.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Session from "../session.ts";
import * as View from "../view.ts";
import * as ActionButton from "./action-button.ts";
import { byId, dialogById, element, price } from "./element.ts";
import * as Gaze from "./gaze.ts";
import * as Icons from "./icons.ts";
import * as Motion from "./motion.ts";
import * as Spoken from "./spoken.ts";
import type { Viewer } from "./viewer.ts";

const { cases } = View.IntentSchema;

const { buttons: buttonWords, cards, chooser, progress } = Catalogs.words;

const PHONE_WIDTH = 700;

const DEAL_MS = 220;

const DEAL_APART_MS = 60;

/** Longer than a slow double click, for what cannot be undone. */
const REST_MS = 1000;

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

/** Games dealt before the shop have none. */
const shopOf = ({ stage }: Run.Run): Option.Option<Shop.Shop> =>
  Run.StageSchema.guards.Shopping(stage)
    ? Option.some(stage.shop)
    : Option.none();

const removalFrom = (
  run: Run.Run,
  shop: Shop.Shop,
  kind: Card.Kind
): ActionButton.Action => {
  const intent = cases.RemovesCard.make({ kind });
  const name = cards.names[kind];
  const cost = shop.removalPrice;
  const spoken = chooser.removeFor(name, cost);

  return Option.match(Run.removalObstacle(run, shop), {
    onNone: () => ({
      cost,
      intent,
      isReady: true,
      spoken,
      text: chooser.remove(name),
    }),
    onSome: (obstacle) => {
      const text = chooser.explain(obstacle);
      const isTooDear = Run.Obstructed.$is("TooDear")(obstacle);

      return {
        intent,
        isReady: false,
        text,
        ...(isTooDear && { cost, spoken: `${spoken}. ${text}` }),
      };
    },
  });
};

const freeRemoval = (run: Run.Run, kind: Card.Kind): ActionButton.Action => ({
  intent: cases.RemovesCard.make({ kind }),
  isReady: Run.canRemove(run),
  text: Run.canRemove(run)
    ? chooser.remove(cards.names[kind])
    : chooser.chooseOneToAdd,
});

/** With no card marked: a new game goes on, an older one has to choose. */
const actionWithoutPick = (fate: Fate.Fate): ActionButton.Action =>
  Run.canSkipCard(fate)
    ? {
        intent: cases.SkipsCard.make({}),
        isReady: true,
        restMs: REST_MS,
        text: chooser.skip,
      }
    : {
        intent: cases.StepsBack.make({}),
        isReady: false,
        text: chooser.chooseCard,
      };

const actionFor = (
  { fate, run }: Session.Session,
  maybePick: Option.Option<Pick>
): ActionButton.Action =>
  Option.match(maybePick, {
    onNone: () => actionWithoutPick(fate),
    onSome: Picked.$match({
      Offered: ({ kind }): ActionButton.Action => ({
        intent: cases.AddsCard.make({ kind }),
        isReady: true,
        text: chooser.add(cards.names[kind]),
      }),
      Owned: ({ kind }) =>
        Option.match(shopOf(run), {
          onNone: () => freeRemoval(run, kind),
          onSome: (shop) => removalFrom(run, shop, kind),
        }),
    }),
  });

const renewalOf = (
  { fate, run }: Session.Session,
  shop: Shop.Shop
): ActionButton.Action => {
  const cost = Shop.renewalPrice(shop);
  const maybeObstacle = Run.renewalObstacle(fate, run, shop);

  return {
    cost,
    intent: cases.RenewsOffer.make({ price: cost }),
    isReady: Option.isNone(maybeObstacle),
    mark: "Again",
    restMs: REST_MS,
    spoken: Array.join(
      [
        chooser.renewFor(cost),
        ...pipe(maybeObstacle, Option.map(chooser.explain), Option.toArray),
      ],
      ". "
    ),
    text: chooser.renew,
  };
};

/** On phones they are as small as on the table, so they use the large text. */
const printedFace = (kind: Card.Kind, { round }: Run.Run) =>
  CardText.face(
    kind,
    Activation.printedTerms(kind, round),
    globalThis.innerWidth < PHONE_WIDTH
  );

/**
 * Between rounds: the shop, or adding a card or removing one in the games dealt
 * before it.
 */
export const make = ({
  ask,
  openProgress,
  setTableVisible,
  viewer,
}: {
  ask: ActionButton.Ask;
  openProgress: () => void;
  setTableVisible: (isVisible: boolean) => void;
  viewer: Viewer;
}) => {
  const node = dialogById("choice");
  const confirm = ActionButton.make("primary", ask);
  const renew = ActionButton.make("plain renew", ask);
  const undo = ActionButton.make("plain", ask);

  const title = element("h2", "");
  const next = element("p", "");
  // The dialog covers the one in the header.
  const opener = element("button", "opener", Icons.draw("Progress"));
  const money = element("div", "money");
  const news = element("p", "spoken");
  const till = element("div", "till", money, confirm.node);

  const heading = element(
    "div",
    "ink-panel heading",
    title,
    next,
    till,
    news,
    opener
  );

  const offeredTitle = element("h3", "");
  const offered = element("div", "offer");
  const ownedTitle = element("h3", "");
  const ownedPrice = element("span", "tag");

  const ownedRow = element("div", "row", ownedTitle, ownedPrice, undo.node);

  const owned = element("div", "own");

  title.id = "choice-title";
  title.tabIndex = -1;
  money.ariaHidden = "true";
  news.setAttribute("role", "status");
  opener.type = "button";
  opener.ariaHasPopup = "dialog";
  opener.ariaLabel = progress.open;
  opener.title = progress.open;
  opener.addEventListener("click", openProgress);
  node.append(
    heading,
    offeredTitle,
    offered,
    renew.node,
    ownedRow,
    owned,
    element("p", "hold", chooser.hold)
  );

  // You have to choose to go on: Escape cannot leave the game halfway. Where
  // this event cannot always be cancelled, `closedby` in index.html stops it.
  node.addEventListener("cancel", (event) => {
    event.preventDefault();
  });
  node.addEventListener("keydown", ({ key, repeat }) => {
    if (key.toLowerCase() === "z" && !repeat) {
      ask(cases.Undoes.make({}));
    }
  });

  let buttons: readonly (readonly [Pick, HTMLButtonElement])[] = [];
  let maybeMarked: Option.Option<Pick> = Option.none();

  const mark = (session: Session.Session, maybePick: Option.Option<Pick>) => {
    const action = actionFor(session, maybePick);

    maybeMarked = maybePick;

    for (const [pick, button] of buttons) {
      button.setAttribute("aria-pressed", `${isPicked(maybePick, pick)}`);
    }

    // Going on without a card must not look like taking one.
    confirm.node.className = View.IntentSchema.guards.SkipsCard(action.intent)
      ? "plain"
      : "primary";
    confirm.show(Option.some(action));
  };

  /** Shows the card as on the table. */
  const makeViewable = (
    button: HTMLButtonElement,
    kind: Card.Kind,
    { round: { edition } }: Run.Run
  ) => {
    const look = () => {
      viewer.passPrinted(
        Option.some({ beside: button, edition, kind, under: heading })
      );
    };

    return Gaze.watch(button, {
      canHold: () => true,
      hold: look,
      leave: () => {
        viewer.passPrinted(Option.none());
      },
      look,
    });
  };

  const makeCard = (session: Session.Session, pick: Pick) => {
    const { fate, run } = session;
    const isOffered = Picked.$is("Offered")(pick);

    const button = element(
      "button",
      isOffered ? "printed" : "printed stamp",
      CardArt.print(pick.kind, {
        index: pick.index,
        maybeFace: isOffered
          ? Option.some(printedFace(pick.kind, run))
          : Option.none(),
      })
    );

    const { wasLongPress } = makeViewable(button, pick.kind, run);

    button.type = "button";
    button.style.rotate = `${CardArt.tiltOf(pick.index)}rad`;
    button.setAttribute("aria-label", cards.names[pick.kind]);
    button.setAttribute(
      "aria-description",
      Array.join(
        Spoken.rulesOf(
          pick.kind,
          Activation.printedTerms(pick.kind, run.round)
        ),
        " "
      )
    );
    button.addEventListener("click", ({ detail }) => {
      if (detail > 0 && wasLongPress()) {
        return;
      }

      // Pressing it again leaves it, unless it is the end of a double click.
      const isLeft =
        Run.canSkipCard(fate) && detail < 2 && isPicked(maybeMarked, pick);

      mark(session, isLeft ? Option.none() : Option.some(pick));

      // With the keyboard (detail 0), on to confirm, as on the table.
      if (detail === 0 && !isLeft) {
        confirm.node.focus();
      }
    });

    return [pick, button] as const;
  };

  /** The new cards drop in, so that it shows that they have changed. */
  const deal = () => {
    if (Motion.isReduced()) {
      return;
    }

    for (const [index, card] of [...offered.children].entries()) {
      card.animate(
        [
          { opacity: 0, transform: "translateY(-24px) scale(1.06)" },
          { opacity: 1, transform: "none" },
        ],
        {
          delay: index * DEAL_APART_MS,
          duration: DEAL_MS,
          easing: "ease-out",
          fill: "backwards",
        }
      );
    }
  };

  const fillShop = (session: Session.Session, shop: Shop.Shop) => {
    const { run } = session;
    const left = Run.moneyOf(run, shop);
    const names = Array.map(Shop.offer(shop), (kind) => cards.names[kind]);

    money.hidden = false;
    money.replaceChildren(
      element("span", "", chooser.money(left)),
      price(left)
    );
    news.textContent = `${chooser.spokenMoney(left)} ${chooser.offered(names)}`;
    offeredTitle.textContent = chooser.takeTitle;
    renew.show(Option.some(renewalOf(session, shop)));
    ownedTitle.textContent = Option.match(shop.maybeRemoved, {
      onNone: () => chooser.removePaying,
      onSome: (kind) => chooser.removed(cards.names[kind]),
    });
    ownedPrice.hidden = Option.isSome(shop.maybeRemoved);
    ownedPrice.replaceChildren(price(shop.removalPrice));
    ownedPrice.setAttribute(
      "aria-disabled",
      `${Option.isSome(Run.removalObstacle(run, shop))}`
    );
    undo.show(
      Option.map(Session.undo(session), () => ({
        intent: cases.Undoes.make({}),
        isReady: true,
        text: buttonWords.undoRemoval,
      }))
    );
  };

  const fillFree = (run: Run.Run) => {
    money.hidden = true;
    news.textContent = "";
    offeredTitle.textContent = chooser.addTitle;
    renew.show(Option.none());
    ownedTitle.textContent = Run.canRemove(run)
      ? chooser.removeTitle
      : chooser.smallestDeck(run.deck.length);
    ownedPrice.hidden = true;
    undo.show(Option.none());
  };

  const fill = (session: Session.Session) => {
    const { run } = session;
    const { deck, number, round, stage } = run;

    const toAdd = Array.map(Run.offerOf(stage), (kind, index) =>
      makeCard(session, Picked.Offered({ index, kind }))
    );

    const toRemove = Array.map(deck, (kind, index) =>
      makeCard(session, Picked.Owned({ index, kind }))
    );

    // The card it was showing may be gone.
    viewer.passPrinted(Option.none());
    buttons = [...toAdd, ...toRemove];
    offered.replaceChildren(...Array.map(toAdd, ([, button]) => button));
    owned.replaceChildren(...Array.map(toRemove, ([, button]) => button));
    title.textContent = chooser.beaten(number, round.points);
    next.textContent = chooser.next({
      goal: Run.goals[number] ?? 0,
      round: number + 1,
    });
    Option.match(shopOf(run), {
      onNone: () => {
        fillFree(run);
      },
      onSome: (shop) => {
        fillShop(session, shop);
      },
    });
    mark(session, Option.none());
  };

  const open = () => {
    document.body.classList.add("choosing");
    setTableVisible(false);
    viewer.moveTo(node);
    node.showModal();

    // Otherwise focus lands on the first card, which then looks already chosen.
    title.focus();
    node.scrollTop = 0;
  };

  let maybeShown: Option.Option<Run.Run> = Option.none();

  return {
    close: () => {
      if (!node.open) {
        return;
      }

      viewer.passPrinted(Option.none());
      viewer.moveTo(byId("game"));
      node.close();
      document.body.classList.remove("choosing");
      setTableVisible(true);
      maybeShown = Option.none();
    },
    isOpen: () => node.open,
    show: (session: Session.Session) => {
      const { run } = session;
      const hadFocus = node.contains(document.activeElement);

      fill(session);

      if (
        Option.exists(maybeShown, (before) => Change.isNewOffer(before, run))
      ) {
        deal();
      }

      maybeShown = Option.some(run);

      if (!node.open) {
        open();
      } else if (hadFocus) {
        // What was pressed is gone or says something else: a second Enter must
        // not press it.
        title.focus({ preventScroll: true });
      }
    },
  };
};

export type Chooser = ReturnType<typeof make>;
