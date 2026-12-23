import type * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import { Array, Option } from "effect";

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
  readonly caption: readonly Piece.Piece[];
  /** With the tilt sign in the corner, the rows fit at a larger size. */
  readonly hasCorner: boolean;
  readonly lines: readonly Line[];
}

/** One activation in the viewer: what it costs and what it does. */
export interface Clause {
  readonly cost: readonly Piece.Piece[];
  readonly effect: string;
  /** The cost and the effect as sentences, to be read aloud. */
  readonly spoken: string;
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

type SoloKind = Exclude<
  Card.Kind,
  "GreenArrows" | "Mouth" | "Rain" | "RedArrows"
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
  Butterfly: () => ({
    caption: cards.captions.Butterfly,
    hasCorner: false,
    lines: [clear(sign("Turn"), text(":"), sign("Clone"), text("1"))],
  }),
  Cherry: () => plainFace("Cherry", "+2"),
  Cloud: ({ maybeObstacle, price }) => ({
    caption: cards.captions.Cloud,
    hasCorner: false,
    lines: [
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
  Flower: () => ({
    caption: cards.captions.Flower,
    hasCorner: true,
    lines: [clear(text(cards.flowerGain))],
  }),
  Lightning: () => ({
    caption: cards.captions.Lightning,
    hasCorner: false,
    lines: [
      clear(sign("Turn"), text(","), sign("Freeze"), text(":"), text("+7")),
    ],
  }),
  Moon: () => ({
    caption: cards.captions.Moon,
    hasCorner: false,
    lines: [clear(sign("Turn"), text(":"), text("+2, +2/"), sign("Freeze"))],
  }),
  Mountain: () => plainFace("Mountain", "+1, +2"),
  Spring: () => plainFace("Spring", "+2"),
  Wind: () => ({
    caption: cards.captions.Wind,
    hasCorner: false,
    lines: [
      clear(sign("Turn"), text(":"), sign("Turn"), text("1,"), text("+6")),
    ],
  }),
  Spider: () => ({
    caption: cards.captions.Spider,
    hasCorner: false,
    lines: [
      clear(
        sign("Turn"),
        text(":"),
        text("1"),
        sign("FreezeRound"),
        text(","),
        text("+6")
      ),
    ],
  }),
  Spiral: () => plainFace("Spiral", cards.spiralGain),
  Star: () => plainFace("Star", "+3"),
  Sun: () => plainFace("Sun", "+1"),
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
};

const paidWith: Record<Card.Payment, Glyph> = {
  Freezing: "Freeze",
  Drawing: "PlaceTurned",
  Points: "Purse",
  Removing: "Remove",
};

const isSolo = (kind: Card.Kind): kind is SoloKind => kind in soloFaces;

const isAim = (means: Activation.Means): means is Card.Aim =>
  Array.contains(
    ["Cloning", "FreezingForRound", "Straightening", "Turning"],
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

const choiceClause = ({
  amount,
  maybeObstacle,
  means,
  total,
}: Activation.Choice): Clause => ({
  ...cards.choices[means]({ amount, total }),
  maybeAmount: Option.some(amount),
  maybeObstacle,
});

const soloClause = (
  wording: English.Wording,
  maybeObstacle: Clause["maybeObstacle"] = Option.none()
): Clause => ({ ...wording, maybeAmount: Option.none(), maybeObstacle });

const soloClauses: Partial<
  Record<Card.Kind, (terms: Activation.Terms) => readonly Clause[]>
> = {
  Cloud: ({ maybeObstacle, price }) => [
    soloClause(cards.cloudDraw(price), maybeObstacle),
  ],
  Lightning: () => [soloClause(cards.lightning)],
  Wave: ({ maybeObstacle, price }) => [
    soloClause(cards.waveTilt),
    soloClause(cards.waveStraighten(price), maybeObstacle),
  ],
};

/** The activations of a card that does more than score when tilted. */
export const clauses = (
  kind: Card.Kind,
  terms: Activation.Terms
): readonly Clause[] =>
  soloClauses[kind]?.(terms) ?? Array.map(terms.choices, choiceClause);
