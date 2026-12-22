import { Array } from "effect";
import { Container, Sprite } from "pixi.js";

import * as CardArt from "../art/card-art.ts";
import { palette } from "../art/palette.ts";
import type * as Layout from "./layout.ts";
import * as Marks from "./marks.ts";

/** Beyond this many, cards in a pile can no longer be told apart. */
const THICKEST = 3;

const PAPER = "#8f63f5";

const back = (art: CardArt.CardArt, index: number) => {
  const root = new Container();
  const edge = new Sprite(art.edge);
  const body = new Sprite(art.bodies[index % art.bodies.length]);

  edge.anchor.set(0.5);
  edge.position.set(-10, 14);
  body.anchor.set(0.5);
  body.tint = PAPER;
  root.addChild(
    edge,
    body,
    Marks.draw("swash", 120, palette.ink),
    Marks.draw("star", 96, palette.gold)
  );
  root.position.set(index * -14, index * -16);
  root.rotation = index * 0.07 - 0.05;

  return root;
};

/** The deck, face down at the edge of the table: cards come from here. */
export const make = (art: CardArt.CardArt) => {
  const root = new Container();
  const backs = Array.makeBy(THICKEST, (index) => back(art, index));

  root.addChild(...backs);

  return {
    root,
    show: ({ size, x, y }: Layout.Slot, cards: number) => {
      root.position.set(x, y);
      root.scale.set(size / CardArt.HEIGHT);

      for (const [index, one] of backs.entries()) {
        one.visible = index < cards;
      }
    },
  };
};

export type Pile = ReturnType<typeof make>;
