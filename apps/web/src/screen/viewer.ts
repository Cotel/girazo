import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option, pipe } from "effect";

import * as CardText from "../art/card-text.ts";
import { line, sign } from "../art/piece.ts";
import * as CardWords from "../language/card-words.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Selection from "../selection.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import { byId, element, picture, pieces, ruled } from "./element.ts";
import type * as Layout from "./layout.ts";

type Ask = (intent: View.Intent) => void;

/** Pinned, it can be pressed; in passing, it is only looked at. */
type Hold = "Passing" | "Pinned";

/** A card outside the table, with its terms as printed. */
export interface Printed {
  readonly beside: HTMLElement;
  /** The rules of the game it is offered in. */
  readonly edition: Round.Edition;
  readonly kind: Card.Kind;
  /** What the copy leaves in view. */
  readonly under: HTMLElement;
}

interface Spot {
  /** From the middle of the card to the edge of its copy. */
  readonly reach: number;
  /** How tall the copy can be, down to the edge of the window. */
  readonly room: number;
  readonly top: number;
  readonly x: number;
  readonly y: number;
}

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
const gainNodes = (lines: readonly string[]): readonly Node[] => {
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
  let maybePrinted: Option.Option<Printed> = Option.none();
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

  /** `maybeChooser`: the card whose options can be pressed here. */
  const clauseNode = (
    kind: Card.Kind,
    { cost, effect, maybeAmount, maybeObstacle, spoken }: CardText.Clause,
    maybeChooser: Option.Option<Card.Id>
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
          Option.all({ amount: maybeAmount, card: maybeChooser }),
          Option.match({
            onNone: () => element("div", "choice", ...lines),
            onSome: (option) =>
              button("choice", cases.ChoosesOption.make(option), ...lines),
          })
        ),
      onSome: (reason) =>
        element(
          "div",
          "choice struck",
          element("s", "", ...lines),
          element("span", "strip", Words.obstacle(words, kind, reason))
        ),
    });
  };

  const rulesOf = (
    kind: Card.Kind,
    terms: Activation.Terms,
    maybeChooser: Option.Option<Card.Id>
  ): readonly Node[] => {
    const clauses = CardText.clauses(kind, terms);

    if (Array.isReadonlyArrayEmpty(clauses)) {
      return gainNodes(CardWords.of(words, kind, terms).gain);
    }

    return Array.flatMap(clauses, (clause, index) => [
      ...(index > 0 ? [element("p", "or", words.cards.or)] : []),
      clauseNode(kind, clause, maybeChooser),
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

  const spotOf = (card: Card.Card): Spot => {
    const { size, x, y } = slotOf(card.id);

    return {
      reach: (size * (card.upright ? UPRIGHT_WIDTH : 1)) / 2 + GAP,
      room: globalThis.innerHeight,
      // The points and the price are above.
      top: byId("table").getBoundingClientRect().top,
      x,
      y,
    };
  };

  const spotBeside = ({ beside, under }: Printed): Spot => {
    const { height, left, top, width } = beside.getBoundingClientRect();

    const roof = under.getBoundingClientRect().bottom + EDGE;

    return {
      reach: width / 2 + GAP,
      room: globalThis.innerHeight - roof,
      top: roof,
      x: left + width / 2,
      y: top + height / 2,
    };
  };

  const place = ({ reach, room, top, x, y }: Spot) => {
    const isPhone = globalThis.innerWidth < PHONE_WIDTH;

    node.classList.toggle("sheet", isPhone);
    node.style.setProperty("--room", `${room}px`);

    if (isPhone) {
      node.style.removeProperty("left");
      node.style.removeProperty("top");

      return;
    }

    const { offsetHeight, offsetWidth } = node;

    // Clear of what is above, if it fits.
    const clearTop = Math.max(
      EDGE,
      Math.min(top, globalThis.innerHeight - offsetHeight - EDGE)
    );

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

  const write = ({
    foot,
    hold,
    kind,
    note,
    rules,
  }: {
    readonly foot: readonly Node[];
    readonly hold: Hold;
    readonly kind: Card.Kind;
    readonly note: string;
    readonly rules: readonly Node[];
  }) => {
    const close = button("close", cases.StepsBack.make({}), "×");

    close.setAttribute("aria-label", words.buttons.close);
    node.dataset.hold = hold;
    node.dataset.kind = kind;
    node.setAttribute("aria-label", words.cards.names[kind]);
    node.replaceChildren(
      picture(kind),
      element(
        "div",
        "text",
        element(
          "div",
          "rules",
          ...rules,
          ...(note === "" ? [] : [element("p", "note", note)])
        ),
        element("div", "foot", ...foot)
      ),
      ...(hold === "Pinned" ? [close] : [])
    );
    node.hidden = false;
  };

  const paintPrinted = (printed: Printed) => {
    const { kind } = printed;

    write({
      foot: [],
      hold: "Passing",
      kind,
      note: CardWords.of(words, kind, printed).note,
      rules: rulesOf(
        kind,
        Activation.printedTerms(kind, printed),
        Option.none()
      ),
    });
    maybeShown = Option.none();
    place(spotBeside(printed));
  };

  const paint = () => {
    if (Option.isSome(maybePrinted)) {
      paintPrinted(maybePrinted.value);

      return;
    }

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
        CardWords.of(words, card.kind, round).note,
        card.isEphemeral ? words.cards.ephemeral : "",
        choosingClone ? words.state.cannotCloneButterfly : "",
      ],
      " "
    ).trim();

    maybeShown = Option.some(card.id);
    write({
      foot: footOf(view, card, hold),
      hold,
      kind: card.kind,
      note,
      rules: rulesOf(
        card.kind,
        Activation.terms(round, card),
        canChoose ? Option.some(card.id) : Option.none()
      ),
    });
    place(spotOf(card));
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
    /** Where the copy is drawn: a dialog hides whatever is outside it. */
    moveTo: (host: HTMLElement) => {
      host.append(node);
    },
    passPrinted: (next: Option.Option<Printed>) => {
      globalThis.clearTimeout(timer);

      const show = () => {
        maybePrinted = next;
        paint();
      };

      if (Option.isNone(next)) {
        show();

        return;
      }

      timer = globalThis.setTimeout(show, PASSING_DELAY_MS);
    },
    render: (next: View.View) => {
      view = next;
      paint();
    },
  };
};

export type Viewer = ReturnType<typeof make>;
