import type * as Card from "@girazo/rules/card";
import { Array, Schema } from "effect";

import * as Drawings from "../art/drawings.ts";
import * as Piece from "../art/piece.ts";
import * as Catalogs from "../language/catalogs.ts";

const { cards } = Catalogs.words;

export const element = <Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  className: string,
  ...children: readonly (Node | string)[]
) => {
  const node = document.createElement(tag);

  node.className = className;
  node.append(...children);

  return node;
};

export const byId = (id: string) => {
  const found = document.querySelector<HTMLElement>(`#${id}`);

  if (found === null) {
    throw new Error(`Falta #${id} en index.html`);
  }

  return found;
};

export const dialogById = (id: string) =>
  Schema.decodeUnknownSync(Schema.instanceOf(HTMLDialogElement))(byId(id));

const image = (className: string, source: string, name: string) => {
  const node = element("img", className);

  node.src = source;
  node.alt = name;
  node.draggable = false;

  return node;
};

export const picture = (kind: Card.Kind) =>
  image("icon", Drawings.pictures[kind], cards.names[kind]);

export const glyph = (name: Drawings.Glyph) =>
  image("glyph", Drawings.glyphs[name], cards.signs[name]);

/** Points to pay or to spend: the purse sign and the figure. */
export const price = (points: number) =>
  element("span", "price", glyph("Purse"), element("b", "", `${points}`));

/** Lettering and signs in a row, as on the card. */
export const pieces = (line: readonly Piece.Piece[]) =>
  Array.map(
    line,
    Piece.Pieced.$match({
      Sign: ({ glyph: name }): Node | string => glyph(name),
      Text: ({ text }): Node | string => element("span", "", text),
    })
  );

/** What is seen of a rule, and the sentence a screen reader gets instead. */
export const ruled = (spoken: string, sight: HTMLElement) => {
  sight.classList.add("sight");
  sight.ariaHidden = "true";

  return [sight, element("span", "spoken", spoken)];
};
