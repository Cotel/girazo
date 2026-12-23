import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option, pipe } from "effect";

import * as CardText from "../art/card-text.ts";
import { line, sign } from "../art/piece.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Selection from "../selection.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import { byId, element, picture, pieces, ruled } from "./element.ts";
import type * as Layout from "./layout.ts";

type Ask = (intent: View.Intent) => void;

/** Pinned, it can be pressed; in passing, it is only looked at. */
type Hold = "Passing" | "Pinned";

const { cases } = View.IntentSchema;

const { words } = Catalogs;

/** A quick double tap must not press what has just appeared. */
const SETTLE_MS = 350;

const PASSING_DELAY_MS = 130;

/**
 * While choosing cards, the copy would cover their neighbours if it came at
 * once.
 */
const CHOOSING_DELAY_MS = 700;

const GAP = 16;

const EDGE = 8;

const PHONE_WIDTH = 700;

const UPRIGHT_WIDTH = 0.714;

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, high));

/**
 * A card that only scores when tilted, told in one sentence split into lines.
 */
const gainNodes = (kind: Card.Kind): readonly Node[] => {
  const lines = words.cards.gains[kind] ?? [];
  const [first = "", ...rest] = lines;

  return ruled(
    `${words.state.whenTilted} ${Array.join(lines, " ")}`,
    element(
      "div",
      "",
      element(
        "p",
        "line",
        ...pieces(line`${sign("Turn")}:`),
        element("span", "effect", first)
      ),
      ...Array.map(rest, (part) => element("p", "effect", part))
    )
  );
};

const tiltWords = (round: Round.Round, card: Card.Card) => {
  const { acts } = words;
  const gain = Round.pointsForTurning(round, card);
  const drawn = Round.pouredBy(round, card);

  if (card.kind === "Cherry") {
    return acts.tiltAndMultiply(Round.multiplierAfterCherry(round));
  }

  if (card.kind === "Spark") {
    return acts.createStar(gain);
  }

  if (drawn === 0) {
    return acts.tiltAndScore(gain);
  }

  return card.kind === "Bubble"
    ? acts.removeAndDraw(drawn)
    : acts.tiltAndDraw(drawn, gain);
};

/** What happens on pressing a card with nothing to choose. */
const actWords = (round: Round.Round, card: Card.Card) => {
  const { acts } = words;

  if (Round.PhaseSchema.guards.ChoosingFree(round.phase)) {
    return acts.straightenFree;
  }

  if (Round.canDrawWith(round, card)) {
    return acts.payAndDraw(round.price);
  }

  return card.upright
    ? tiltWords(round, card)
    : acts.payAndStraightenWave(round.price, round.multiplier);
};

export const make = ({
  ask,
  slotOf,
}: {
  ask: Ask;
  slotOf: (id: Card.Id) => Layout.Slot;
}) => {
  const node = byId("viewer");

  let view: View.View | null = null;
  let maybePassing: Option.Option<Card.Id> = Option.none();
  let maybeShown: Option.Option<Card.Id> = Option.none();
  let openedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const button = (
    className: string,
    intent: View.Intent,
    ...children: readonly (Node | string)[]
  ) => {
    const made = element("button", className, ...children);

    made.type = "button";
    made.addEventListener("click", () => {
      if (performance.now() - openedAt > SETTLE_MS) {
        ask(intent);
      }
    });

    return made;
  };

  const clauseNode = (
    card: Card.Card,
    { cost, effect, maybeAmount, maybeObstacle, spoken }: CardText.Clause,
    canChoose: boolean
  ) => {
    const lines = ruled(
      spoken,
      element(
        "span",
        "",
        element("span", "line", ...pieces(cost)),
        element("span", "effect", effect)
      )
    );

    return Option.match(maybeObstacle, {
      onNone: () =>
        pipe(
          maybeAmount,
          Option.filter(() => canChoose),
          Option.match({
            onNone: () => element("div", "choice", ...lines),
            onSome: (amount) =>
              button(
                "choice",
                cases.ChoosesOption.make({ amount, card: card.id }),
                ...lines
              ),
          })
        ),
      onSome: (reason) =>
        element(
          "div",
          "choice struck",
          element("s", "", ...lines),
          element("span", "strip", Words.obstacle(words, card.kind, reason))
        ),
    });
  };

  const rulesOf = (
    round: Round.Round,
    card: Card.Card,
    canChoose: boolean
  ): readonly Node[] => {
    const clauses = CardText.clauses(card.kind, Activation.terms(round, card));

    if (Array.isReadonlyArrayEmpty(clauses)) {
      return gainNodes(card.kind);
    }

    return Array.flatMap(clauses, (clause, index) => [
      ...(index > 0 ? [element("p", "or", words.cards.or)] : []),
      clauseNode(card, clause, canChoose),
    ]);
  };

  const footOf = (
    { attention, session }: View.View,
    card: Card.Card,
    hold: Hold
  ): readonly Node[] => {
    const { round } = session.run;
    const standing = Words.standing(words, round, card);

    const canAct =
      Selection.canActivate(round, card) &&
      !Selection.isAttending.Choosing(attention);

    if (!canAct) {
      return standing === "" ? [] : [element("p", "strip", standing)];
    }

    const hasOptions =
      Selection.hasOptions(round, card) &&
      !Round.PhaseSchema.guards.ChoosingFree(round.phase);

    // It can act, so what holds it is not told by what it cannot do.
    const held = Words.held(words, card, round.turn);
    const holding = held === "" ? [] : [element("p", "strip", held)];

    if (hold === "Passing") {
      return [
        ...holding,
        element(
          "p",
          "hint",
          hasOptions || Selection.hasTwoUses(round, card)
            ? words.acts.clickToChoose
            : actWords(round, card)
        ),
      ];
    }

    if (Option.isNone(Selection.directMoves(round, card))) {
      return holding;
    }

    const activates = cases.Activates.make({ card: card.id });

    // In the order the card has them: the tilt on top.
    return [
      ...holding,
      ...(Selection.hasTwoUses(round, card)
        ? [
            button(
              "primary",
              cases.TiltsCard.make({ card: card.id }),
              tiltWords(round, card)
            ),
          ]
        : []),
      hasOptions
        ? button("plain", activates, words.acts.justTilt)
        : button("primary", activates, actWords(round, card)),
    ];
  };

  const place = (card: Card.Card) => {
    const isPhone = globalThis.innerWidth < PHONE_WIDTH;

    node.classList.toggle("sheet", isPhone);

    if (isPhone) {
      node.removeAttribute("style");

      return;
    }

    const { size, x, y } = slotOf(card.id);
    const { offsetHeight, offsetWidth } = node;

    // Clear of the scoreboard if it fits: the points and the price are there.
    const clearTop = Math.max(
      EDGE,
      Math.min(
        byId("table").getBoundingClientRect().top,
        globalThis.innerHeight - offsetHeight - EDGE
      )
    );

    const reach = (size * (card.upright ? UPRIGHT_WIDTH : 1)) / 2 + GAP;

    const left =
      x < globalThis.innerWidth / 2 ? x + reach : x - reach - offsetWidth;

    Object.assign(node.style, {
      left: `${clamp(left, EDGE, globalThis.innerWidth - offsetWidth - EDGE)}px`,
      top: `${clamp(y - offsetHeight / 2, clearTop, globalThis.innerHeight - offsetHeight - EDGE)}px`,
    });
  };

  const hide = () => {
    node.hidden = true;
    maybeShown = Option.none();
  };

  const paint = () => {
    const pinned = pipe(
      Option.fromNullishOr(view),
      Option.map(({ attention }) => attention),
      Option.filter(Selection.isAttending.Consulting),
      Option.map(({ card }) => card)
    );

    const maybeId = Option.orElse(pinned, () => maybePassing);

    const maybeCard = Option.flatMap(maybeId, (id) =>
      Option.flatMap(Option.fromNullishOr(view), ({ session }) =>
        Round.findCard(session.run.round, id)
      )
    );

    if (view === null || Option.isNone(maybeCard)) {
      hide();

      return;
    }

    const card = maybeCard.value;
    const { round } = view.session.run;
    const hold: Hold = Option.isSome(pinned) ? "Pinned" : "Passing";

    const canChoose =
      hold === "Pinned" && card.upright && Selection.canActivate(round, card);

    if (!Option.contains(maybeShown, card.id) || node.dataset.hold !== hold) {
      openedAt = performance.now();
    }

    const choosingClone = Words.explainCloning(round, card, view.attention);

    const note = Array.join(
      [
        words.cards.notes[card.kind],
        card.isEphemeral ? words.cards.ephemeral : "",
        choosingClone ? words.state.cannotCloneButterfly : "",
      ],
      " "
    ).trim();

    maybeShown = Option.some(card.id);
    node.dataset.hold = hold;
    node.dataset.kind = card.kind;
    node.setAttribute("aria-label", words.cards.names[card.kind]);

    const close = button("close", cases.StepsBack.make({}), "×");

    close.setAttribute("aria-label", words.buttons.close);
    node.replaceChildren(
      picture(card.kind),
      element(
        "div",
        "text",
        element(
          "div",
          "rules",
          ...rulesOf(round, card, canChoose),
          ...(note === "" ? [] : [element("p", "note", note)])
        ),
        element("div", "foot", ...footOf(view, card, hold))
      ),
      ...(hold === "Pinned" ? [close] : [])
    );
    node.hidden = false;
    place(card);
  };

  /**
   * The pinned copy is not repainted on looking at another: a click halfway
   * through would be lost.
   */
  const passTo = (next: Option.Option<Card.Id>) => {
    maybePassing = next;

    if (Option.isNone(maybeShown) || node.dataset.hold !== "Pinned") {
      paint();
    }
  };

  // Tapping outside closes it; tapping another card already switches to it.
  document.addEventListener("pointerdown", ({ target }) => {
    const isConsulting =
      view !== null && Selection.isAttending.Consulting(view.attention);

    const isOutside =
      target instanceof Element && target.closest("#viewer, .hand") === null;

    if (isConsulting && isOutside) {
      ask(cases.StepsBack.make({}));
    }
  });

  return {
    /** Moves focus to the first thing that can be pressed. */
    focusFirst: () => {
      node.querySelector<HTMLElement>("button:not(.close)")?.focus();
    },
    hasFocus: () => node.contains(document.activeElement),
    pass: (next: Option.Option<Card.Id>) => {
      globalThis.clearTimeout(timer);

      if (Option.isNone(next)) {
        passTo(next);

        return;
      }

      const isChoosing =
        view !== null && Selection.isAttending.Choosing(view.attention);

      timer = globalThis.setTimeout(
        () => {
          passTo(next);
        },
        isChoosing ? CHOOSING_DELAY_MS : PASSING_DELAY_MS
      );
    },
    render: (next: View.View) => {
      view = next;
      paint();
    },
  };
};

export type Viewer = ReturnType<typeof make>;
