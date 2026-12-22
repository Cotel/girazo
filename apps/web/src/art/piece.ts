import { Array, Data, pipe } from "effect";

import type { Glyph } from "./drawings.ts";

/** A bit of a line: lettering or a sign. */
export type Piece = Data.TaggedEnum<{
  Sign: { readonly glyph: Glyph };
  Text: { readonly text: string };
}>;

export const Pieced = Data.taggedEnum<Piece>();

export const sign = (glyph: Glyph) => Pieced.Sign({ glyph });

export const text = (value: string) => Pieced.Text({ text: value });

const written = (value: string): readonly Piece[] =>
  value === "" ? [] : [text(value)];

/**
 * A whole line with its signs in place, so each language orders it its own way:
 * line`${sign("Turn")}: +3`.
 */
export const line = (
  words: TemplateStringsArray,
  ...inserts: readonly Piece[]
): readonly Piece[] =>
  pipe(
    words,
    Array.flatMap((word, index) => [
      ...written(word.trim()),
      ...Array.take(Array.drop(inserts, index), 1),
    ])
  );
