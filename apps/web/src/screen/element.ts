import type * as Card from "@girazo/rules/card";
import { Array, Schema } from "effect";

import * as CardText from "../art/card-text.ts";
import * as Drawings from "../art/drawings.ts";
import * as Words from "../words.ts";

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
  image("icon", Drawings.pictures[kind], Words.names[kind]);

export const glyph = (name: Drawings.Glyph) =>
  image("glyph", Drawings.glyphs[name], CardText.speakGlyph(name));

/** Letra y signos seguidos, como en la carta. */
export const pieces = (line: readonly CardText.Piece[]) =>
  Array.map(line, (piece, index) => {
    if (CardText.Pieced.$is("Text")(piece)) {
      return element("span", "", piece.text);
    }

    const icon = glyph(piece.glyph);
    const previous = line[index - 1];

    if (
      piece.glyph === "Purse" &&
      previous &&
      CardText.Pieced.$is("Text")(previous) &&
      previous.text === "1"
    ) {
      icon.alt = "punto";
    }

    return icon;
  });
