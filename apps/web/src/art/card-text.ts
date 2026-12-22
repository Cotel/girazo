import type * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import { Array, Data, Option } from "effect";

import type { Glyph } from "./drawings.ts";

/** Un trozo de una línea: letra o signo. */
export type Piece = Data.TaggedEnum<{
  Sign: { readonly glyph: Glyph };
  Text: { readonly text: string };
}>;

export const Pieced = Data.taggedEnum<Piece>();

export interface Line {
  readonly isStruck: boolean;
  readonly pieces: readonly Piece[];
}

/** Lo escrito en la carta de la mesa. */
export interface Face {
  readonly caption: readonly Piece[];
  /** Con el signo de girar en la esquina, las filas caben más grandes. */
  readonly hasCorner: boolean;
  readonly lines: readonly Line[];
}

/** Una activación en el visualizador: lo que cuesta y lo que hace. */
export interface Clause {
  readonly cost: readonly Piece[];
  readonly effect: string;
  /** Cuántas endereza, si hay que elegirlas. */
  readonly maybeAmount: Option.Option<number>;
  readonly maybeObstacle: Option.Option<Activation.Obstacle>;
}

const sign = (glyph: Glyph) => Pieced.Sign({ glyph });

const text = (value: string) => Pieced.Text({ text: value });

const written = (value: string) => (value === "" ? [] : [text(value)]);

const plural = (amount: number, one: string, many: string) =>
  amount === 1 ? one : many;

const clear = (...pieces: readonly Piece[]): Line => ({
  isStruck: false,
  pieces,
});

const turnFor = (gain: string) => clear(sign("Turn"), text(":"), text(gain));

const plainFace = (gain: string, ...caption: readonly Piece[]): Face => ({
  caption,
  hasCorner: false,
  lines: [turnFor(gain)],
});

type SoloKind = Exclude<
  Card.Kind,
  "Arch" | "GreenArrows" | "Mouth" | "Rain" | "RedArrows"
>;

const soloFaces: Record<SoloKind, (terms: Activation.Terms) => Face> = {
  Butterfly: () => ({
    caption: [text("este turno")],
    hasCorner: false,
    lines: [clear(sign("Turn"), text(":"), sign("Clone"), text("1"))],
  }),
  Cherry: () => plainFace("+2", text("la próxima ×2")),
  Cloud: ({ maybeObstacle, price }) => ({
    caption: [text("del mazo")],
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
  Eye: () => plainFace("+2", text("Fin* +3")),
  Flower: () => plainFace("+1", text("por girada")),
  Lightning: () => ({
    caption: [text("congela esta")],
    hasCorner: false,
    lines: [
      clear(sign("Turn"), text(","), sign("Freeze"), text(":"), text("+7")),
    ],
  }),
  Moon: () => plainFace("+1", text("por hueco")),
  Mountain: () => plainFace("+2", text("por otra de pie")),
  Spider: ({ choices }) => ({
    caption: [text("toda la ronda")],
    hasCorner: false,
    lines: [
      {
        isStruck: Array.some(choices, ({ maybeObstacle }) =>
          Option.isSome(maybeObstacle)
        ),
        pieces: [
          sign("Turn"),
          text(","),
          text("1"),
          sign("FreezeRound"),
          text(":"),
          text("+7"),
        ],
      },
    ],
  }),
  Spiral: () => plainFace("+2", text("por precio*")),
  Star: () => plainFace("+3", text("puntos")),
  Sun: () => plainFace("+8", text("−1 por"), sign("Pile")),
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
  Turning: "Turn",
};

const captions: Record<Exclude<Card.Kind, SoloKind>, string> = {
  Arch: "sin activar",
  GreenArrows: "",
  Mouth: "+4 puntos",
  Rain: "+1 punto",
  RedArrows: "",
};

const isSolo = (kind: Card.Kind): kind is SoloKind => !(kind in captions);

const isAim = (means: Activation.Means): means is Card.Aim =>
  Array.contains(["Cloning", "FreezingForRound"], means);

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
        caption: written(captions[kind]),
        hasCorner: isSmall,
        lines: Array.map(terms.choices, (choice) =>
          straightenerLine(choice, isSmall)
        ),
      };

const costOf: Record<Activation.Means, (total: number) => readonly Piece[]> = {
  Freezing: (total) => [
    text(","),
    sign("Freeze"),
    text(`${total} ${plural(total, "girada", "giradas")}:`),
  ],
  Cloning: () => [text(":")],
  Drawing: (total) => [
    text(","),
    sign("PlaceTurned"),
    text(`${total} del mazo:`),
  ],
  FreezingForRound: () => [
    text(","),
    sign("FreezeRound"),
    text("otra girada:"),
  ],
  Points: (total) => [text(","), text(`${total}`), sign("Purse"), text(":")],
  Removing: (total) => [
    text(","),
    sign("Remove"),
    text(total === 1 ? "otra carta:" : `otras ${total} cartas:`),
  ],
  Turning: (total) => [
    text(","),
    sign("Turn"),
    text(total === 1 ? "otra carta:" : `otras ${total} cartas:`),
  ],
};

const straightens = (amount: number) =>
  amount === 1 ? "Endereza otra carta." : `Endereza otras ${amount} cartas.`;

const effectOf: Record<Activation.Means, (amount: number) => string> = {
  Freezing: straightens,
  Cloning: () => "Pon de pie un clon de otra carta.",
  Drawing: () => "Endereza otra carta y suma 1 punto.",
  FreezingForRound: () => "Suma 7 puntos.",
  Points: straightens,
  Removing: () => "Endereza otra carta y suma 4 puntos.",
  Turning: straightens,
};

const choiceClause = ({
  amount,
  maybeObstacle,
  means,
  total,
}: Activation.Choice): Clause => ({
  cost: [sign("Turn"), ...costOf[means](total)],
  effect: effectOf[means](amount),
  maybeAmount: Option.some(amount),
  maybeObstacle,
});

const soloClause = (
  cost: readonly Piece[],
  effect: string,
  maybeObstacle: Clause["maybeObstacle"] = Option.none()
): Clause => ({ cost, effect, maybeAmount: Option.none(), maybeObstacle });

const soloClauses: Partial<
  Record<Card.Kind, (terms: Activation.Terms) => readonly Clause[]>
> = {
  Cloud: ({ maybeObstacle, price }) => [
    soloClause(
      [text(`${price}`), sign("Purse"), text(":")],
      "Pon en la mesa la carta de arriba del mazo, de pie.",
      maybeObstacle
    ),
  ],
  Lightning: () => [
    soloClause(
      [sign("Turn"), text(","), sign("Freeze"), text("esta:")],
      "Suma 7 puntos."
    ),
  ],
  Wave: ({ maybeObstacle, price }) => [
    soloClause([sign("Turn"), text(":")], "Suma 2 puntos."),
    soloClause(
      [
        sign("Straighten"),
        text("esta,"),
        text(`${price}`),
        sign("Purse"),
        text(":"),
      ],
      "Suma 1 punto.",
      maybeObstacle
    ),
  ],
};

/** Las activaciones de una carta que no solo suma al girarse. */
export const clauses = (
  kind: Card.Kind,
  terms: Activation.Terms
): readonly Clause[] =>
  soloClauses[kind]?.(terms) ?? Array.map(terms.choices, choiceClause);

/** Lo que hace al girarla la carta que solo suma. */
export const gains: Partial<Record<Card.Kind, readonly string[]>> = {
  Cherry: [
    "Suma 2 puntos.",
    "Tu próxima puntuación",
    "de este turno vale el doble.",
  ],
  Eye: ["Suma 2 puntos."],
  Flower: ["Suma 1 punto", "por cada carta girada."],
  Moon: ["Suma 1 punto", "por cada hueco de la mesa."],
  Mountain: ["Suma 2 puntos", "por cada otra carta de pie."],
  Spiral: ["Suma 2 puntos", "por el precio actual."],
  Star: ["Suma 3 puntos."],
  Sun: ["Suma 8 puntos,", "menos 1 por cada carta", "que quede en el mazo."],
};

/** La letra pequeña del visualizador. */
export const notes: Record<Card.Kind, string> = {
  Arch: "Las cartas que giras para pagar no se activan.",
  Butterfly: "Desaparece al acabar el turno.",
  Cherry: "",
  Cloud: "No se gira al usarla.",
  Eye: "Si acaba el turno enderezado, suma 3 puntos.",
  Flower: "Cuenta también esta.",
  GreenArrows: "Congela hasta el fin del próximo turno.",
  Lightning: "Congela hasta el fin del próximo turno.",
  Moon: "En la mesa caben 9 cartas.",
  Mountain: "",
  Mouth: "Las cartas que quitas vuelven en la ronda siguiente.",
  Rain: "Las cartas del mazo entran giradas.",
  RedArrows: "Paga el total indicado en puntos.",
  Spider: "La congela para el resto de la ronda.",
  Spiral: "Máximo, 8 puntos.",
  Star: "",
  Sun: "",
  Wave: "",
};

const spoken: Record<Glyph, string> = {
  Freeze: "congelar",
  Clone: "clon",
  FreezeRound: "congelar toda la ronda",
  Pile: "mazo",
  Place: "poner",
  PlaceTurned: "poner giradas",
  Purse: "puntos",
  Remove: "quitar",
  Straighten: "enderezar",
  Turn: "girar",
};

export const speakGlyph = (glyph: Glyph) => spoken[glyph];

/** Una línea leída en voz alta. */
export const speak = (pieces: readonly Piece[]) =>
  Array.join(
    Array.map(
      pieces,
      Pieced.$match({
        Sign: ({ glyph }) => spoken[glyph],
        Text: ({ text: value }) => value,
      })
    ),
    " "
  )
    .replaceAll(" ,", ",")
    .replaceAll(" :", ":")
    .replaceAll(/\b1 puntos/gu, "1 punto");
