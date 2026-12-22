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
  readonly caption: string;
  /** Con el signo de girar en la esquina, las filas caben más grandes. */
  readonly hasCorner: boolean;
  readonly lines: readonly Line[];
}

/** Una activación en el visualizador: lo que cuesta y lo que hace. */
export interface Clause {
  readonly cost: readonly Piece[];
  readonly effect: string;
}

const sign = (glyph: Glyph) => Pieced.Sign({ glyph });

const text = (value: string) => Pieced.Text({ text: value });

const plural = (amount: number, one: string, many: string) =>
  amount === 1 ? one : many;

const paidWith: Record<Card.Payment, Glyph> = {
  Blocking: "Block",
  Points: "Purse",
  Turning: "Turn",
};

const plainFaces: Partial<Record<Card.Kind, readonly [string, string]>> = {
  Eye: ["+2", "Fin* +3"],
  Flower: ["+1", "por girada"],
  Star: ["+3", "puntos"],
};

export const face = (
  kind: Card.Kind,
  choices: readonly Activation.Choice[],
  isSmall: boolean
): Face => {
  const [gain, caption] = plainFaces[kind] ?? ["", ""];

  if (gain !== "") {
    return {
      caption,
      hasCorner: false,
      lines: [
        { isStruck: false, pieces: [sign("Turn"), text(":"), text(gain)] },
      ],
    };
  }

  return {
    caption: kind === "Arch" ? "sin activar" : "",
    hasCorner: isSmall,
    lines: Array.map(choices, ({ amount, maybeObstacle, payment, total }) => ({
      isStruck: Option.isSome(maybeObstacle),
      pieces: [
        ...(isSmall ? [] : [sign("Turn"), text(",")]),
        text(`${total}`),
        sign(paidWith[payment]),
        text(":"),
        sign("Straighten"),
        text(`${amount}`),
      ],
    })),
  };
};

const costOf: Record<Card.Payment, (total: number) => readonly Piece[]> = {
  Blocking: (total) => [
    sign("Block"),
    text(`${total} ${plural(total, "girada", "giradas")}:`),
  ],
  Points: (total) => [text(`${total}`), sign("Purse"), text(":")],
  Turning: (total) => [
    sign("Turn"),
    text(total === 1 ? "otra carta:" : `otras ${total} cartas:`),
  ],
};

export const clause = ({
  amount,
  payment,
  total,
}: Activation.Choice): Clause => ({
  cost: [sign("Turn"), text(","), ...costOf[payment](total)],
  effect:
    amount === 1 ? "Endereza otra carta." : `Endereza otras ${amount} cartas.`,
});

/** Lo que hace al girarla la carta que solo suma. */
export const gains: Record<Card.Kind, readonly string[]> = {
  Arch: [],
  Eye: ["Suma 2 puntos."],
  Flower: ["Suma 1 punto", "por cada carta girada."],
  GreenArrows: [],
  RedArrows: [],
  Star: ["Suma 3 puntos."],
};

/** La letra pequeña del visualizador. */
export const notes: Record<Card.Kind, string> = {
  Arch: "Las cartas que giras para pagar no se activan.",
  Eye: "Si acaba el turno enderezado, suma 3 puntos.",
  Flower: "Cuenta también esta.",
  GreenArrows: "Bloquea hasta el fin del próximo turno.",
  RedArrows: "Paga el total indicado en puntos.",
  Star: "",
};

const spoken: Record<Glyph, string> = {
  Block: "bloquear",
  Purse: "puntos",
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
