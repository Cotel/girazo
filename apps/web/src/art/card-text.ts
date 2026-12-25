import type * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option } from "effect";

import * as CardWords from "../language/card-words.ts";
import * as Catalogs from "../language/catalogs.ts";
import type * as English from "../language/en.ts";
import type { Glyph } from "./drawings.ts";
import * as Piece from "./piece.ts";

const { sign, text } = Piece;

const { cards } = Catalogs.words;

export interface Line {
  readonly isStruck: boolean;
  readonly pieces: readonly Piece.Piece[];
}

/** What is written on the card on the table. */
export interface Face {
  /** At most two lines. */
  readonly caption: readonly (readonly Piece.Piece[])[];
  /** With the tilt sign in the corner, the rows fit at a larger size. */
  readonly hasCorner: boolean;
  readonly lines: readonly Line[];
}

/** One activation in the viewer: what it costs and what it does. */
export interface Clause extends English.Wording {
  /** How many it straightens, if you have to choose them. */
  readonly maybeAmount: Option.Option<number>;
  readonly maybeObstacle: Option.Option<Activation.Obstacle>;
}

const clear = (...pieces: readonly Piece.Piece[]): Line => ({
  isStruck: false,
  pieces,
});

const turnFor = (gain: string) => clear(sign("Turn"), text(":"), text(gain));

const plainFace = (kind: Card.Kind, gain: string): Face => ({
  caption: cards.captions[kind],
  hasCorner: false,
  lines: [turnFor(gain)],
});

const captionOf = (kind: Card.Kind, terms: Activation.Terms) =>
  CardWords.of(Catalogs.words, kind, terms).caption;

type SoloKind = Exclude<
  Card.Kind,
  "GreenArrows" | "Key" | "Mouth" | "RedArrows"
>;

const isBlocked = ({ choices }: Activation.Terms) =>
  Array.some(choices, ({ maybeObstacle }) => Option.isSome(maybeObstacle));

const soloFaces: Record<SoloKind, (terms: Activation.Terms) => Face> = {
  Arch: (terms) => ({
    caption: cards.captions.Arch,
    hasCorner: false,
    lines: [
      {
        isStruck: isBlocked(terms),
        pieces: [sign("Turn"), text(":"), sign("Straighten"), text("1")],
      },
    ],
  }),
  Bell: () => plainFace("Bell", "+3"),
  Broom: (terms) => ({
    caption: cards.captions.Broom,
    hasCorner: false,
    lines: [
      {
        isStruck: isBlocked(terms),
        pieces: [
          sign("Turn"),
          text(","),
          sign("Remove"),
          text("1:"),
          text("+7"),
        ],
      },
    ],
  }),
  Bubble: ({ maybeObstacle }) => ({
    caption: cards.captions.Bubble,
    hasCorner: false,
    lines: [
      {
        isStruck: Option.isSome(maybeObstacle),
        pieces: [
          sign("Turn"),
          text(","),
          sign("Remove"),
          text(":"),
          sign("Place"),
          text("2"),
          sign("Ephemeral"),
        ],
      },
    ],
  }),
  Butterfly: () => ({
    caption: cards.captions.Butterfly,
    hasCorner: false,
    lines: [clear(sign("Turn"), text(":"), sign("Clone"), text("1"))],
  }),
  Cherry: () => plainFace("Cherry", cards.cherryGain),
  Cloud: ({ maybeObstacle, price }) => ({
    caption: [],
    hasCorner: false,
    lines: [
      turnFor("+1"),
      {
        isStruck: Option.isSome(maybeObstacle),
        pieces: [
          text(`${price}`),
          sign("Purse"),
          text(":"),
          sign("Place"),
          text("1"),
        ],
      },
    ],
  }),
  Eye: () => plainFace("Eye", "+2"),
  Flower: () => plainFace("Flower", cards.flowerGain),
  Heron: (terms) => ({
    ...plainFace("Heron", "+4"),
    caption: captionOf("Heron", terms),
  }),
  Igloo: (terms) => ({
    ...plainFace("Igloo", "+3"),
    caption: captionOf("Igloo", terms),
  }),
  Lantern: () => plainFace("Lantern", "+4"),
  Lightning: (terms) => ({
    caption: captionOf("Lightning", terms),
    hasCorner: false,
    lines: [
      Round.hasLocks(terms)
        ? clear(sign("Turn"), text(","), sign("Freeze"), text(":"), text("+7"))
        : turnFor(cards.lightningGain),
    ],
  }),
  Moon: (terms) => ({
    caption: captionOf("Moon", terms),
    hasCorner: false,
    lines: [
      clear(
        sign("Turn"),
        text(":"),
        text("+2, +2/"),
        sign("Freeze"),
        ...(Round.hasLocks(terms) ? [sign("Lock")] : [])
      ),
    ],
  }),
  Mountain: () => plainFace("Mountain", "+1, +2"),
  Rain: () => ({
    caption: cards.captions.Rain,
    hasCorner: false,
    lines: [
      clear(
        sign("Turn"),
        text(":"),
        sign("PlaceTurned"),
        text("2,"),
        text("+1")
      ),
    ],
  }),
  Scales: () => plainFace("Scales", "+3"),
  Spark: ({ maybeObstacle }) => ({
    caption: cards.captions.Spark,
    hasCorner: false,
    lines: [
      {
        isStruck: Option.isSome(maybeObstacle),
        pieces: [
          sign("Turn"),
          text(":"),
          text(cards.names.Star),
          sign("Ephemeral"),
        ],
      },
    ],
  }),
  Spring: () => plainFace("Spring", "+2"),
  Wind: () => ({
    caption: cards.captions.Wind,
    hasCorner: false,
    lines: [
      clear(sign("Turn"), text(":"), sign("Turn"), text("1,"), text("+6")),
    ],
  }),
  Spider: (terms) => ({
    caption: captionOf("Spider", terms),
    hasCorner: false,
    lines: [
      clear(
        sign("Turn"),
        text(":"),
        text("1"),
        sign(Round.hasLocks(terms) ? "Lock" : "Freeze"),
        text(","),
        text("+6")
      ),
    ],
  }),
  Spiral: () => plainFace("Spiral", cards.spiralGain),
  Star: () => plainFace("Star", "+3"),
  Sun: () => plainFace("Sun", "+1"),
  Top: (terms) => ({
    ...plainFace("Top", "+2"),
    caption: captionOf("Top", terms),
  }),
  Trident: () => plainFace("Trident", "+3"),
  Wave: ({ maybeObstacle, price }) => ({
    caption: [],
    hasCorner: false,
    lines: [
      turnFor("+2"),
      {
        isStruck: Option.isSome(maybeObstacle),
        pieces: [
          sign("Straighten"),
          text(","),
          text(`${price}`),
          sign("Purse"),
          text(":"),
          text("+1"),
        ],
      },
    ],
  }),
  Yoyo: () => plainFace("Yoyo", "+2"),
};

const paidWith: Record<Card.Payment, Glyph> = {
  Freezing: "Freeze",
  Points: "Purse",
  Removing: "Remove",
};

const isSolo = (kind: Card.Kind): kind is SoloKind => kind in soloFaces;

const isAim = (means: Activation.Means): means is Card.Aim =>
  Array.contains(
    ["Chilling", "Cloning", "Locking", "Straightening", "Sweeping", "Turning"],
    means
  );

const straightenerLine = (
  { amount, maybeObstacle, means, total }: Activation.Choice,
  isSmall: boolean
): Line => ({
  isStruck: Option.isSome(maybeObstacle),
  pieces: [
    ...(isSmall ? [] : [sign("Turn"), text(",")]),
    text(`${total}`),
    sign(isAim(means) ? "Turn" : paidWith[means]),
    text(":"),
    sign("Straighten"),
    text(`${amount}`),
  ],
});

export const face = (
  kind: Card.Kind,
  terms: Activation.Terms,
  isSmall: boolean
): Face =>
  isSolo(kind)
    ? soloFaces[kind](terms)
    : {
        caption: cards.captions[kind],
        hasCorner: isSmall,
        lines: Array.map(terms.choices, (choice) =>
          straightenerLine(choice, isSmall)
        ),
      };

const choiceClause =
  (kind: Card.Kind) =>
  ({
    amount,
    maybeObstacle,
    means,
    prize,
    total,
  }: Activation.Choice): Clause => ({
    ...cards.choices[means]({
      amount,
      name: cards.names[kind],
      prize,
      total,
    }),
    maybeAmount: Option.some(amount),
    maybeObstacle,
  });

const soloClause = (
  { cost, effect }: English.Wording,
  maybeObstacle: Clause["maybeObstacle"] = Option.none()
): Clause => ({ cost, effect, maybeAmount: Option.none(), maybeObstacle });

/** What the cards that can also be paid do for it. */
const paidUses: Partial<Record<Card.Kind, (price: number) => English.Wording>> =
  {
    Cloud: cards.cloudDraw,
    Wave: cards.waveStraighten,
  };

const soloClauses = (
  kind: Card.Kind,
  terms: Activation.Terms
): readonly Clause[] => {
  const tilt = CardWords.of(Catalogs.words, kind, terms);
  const paidUse = paidUses[kind];

  // What is missing stops the use that is paid for, if there is one.
  return paidUse === undefined
    ? [soloClause(tilt, terms.maybeObstacle)]
    : [soloClause(tilt), soloClause(paidUse(terms.price), terms.maybeObstacle)];
};

/** Cloud and Wave can do both of theirs; Flame and Sprout, only one. */
export const areAlternatives = (written: readonly Clause[]) =>
  written.length > 1 &&
  Array.every(written, ({ maybeAmount }) => Option.isSome(maybeAmount));

/** Every way to use a card, each in a sentence. */
export const clauses = (
  kind: Card.Kind,
  terms: Activation.Terms
): readonly Clause[] =>
  Array.match(terms.choices, {
    onEmpty: () => soloClauses(kind, terms),
    onNonEmpty: Array.map(choiceClause(kind)),
  });
