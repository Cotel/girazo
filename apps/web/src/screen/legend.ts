import type * as Card from "@girazo/rules/card";
import { Array, Record } from "effect";

import * as CardArt from "../art/card-art.ts";
import * as Words from "../words.ts";

const kinds: readonly Card.Kind[] = [
  "Star",
  "Eye",
  "Flower",
  "RedArrows",
  "Arch",
  "GreenArrows",
];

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

/** Los pictogramas como imágenes, para los textos de fuera de la mesa. */
export const makeIcons = () => {
  const sources = Record.map(Words.names, (_name, kind) =>
    CardArt.pictogramCanvas(kind).toDataURL()
  );

  return (kind: Card.Kind) => {
    const image = element("img", "icon");

    image.src = sources[kind];
    image.alt = Words.names[kind];

    return image;
  };
};

export type Icons = ReturnType<typeof makeIcons>;

export const make = (icons: Icons) => {
  const rows = Array.map(kinds, (kind) =>
    element("li", "", icons(kind), element("span", "", Words.effects[kind]))
  );

  return element(
    "div",
    "legend",
    element("ul", "", ...rows),
    element("p", "note", Words.blockedRule)
  );
};
