import type * as Card from "@girazo/rules/card";

import arch from "./svg/arco.svg";
import block from "./svg/bloquear.svg";
import purse from "./svg/bolsa.svg";
import greenArrows from "./svg/brote.svg";
import straighten from "./svg/enderezar.svg";
import star from "./svg/estrella.svg";
import flower from "./svg/flor.svg";
import turn from "./svg/girar.svg";
import redArrows from "./svg/llama.svg";
import eye from "./svg/ojo.svg";

/** Los signos pequeños con los que se escriben costes y efectos. */
export type Glyph = "Block" | "Purse" | "Straighten" | "Turn";

export const pictures: Record<Card.Kind, string> = {
  Arch: arch,
  Eye: eye,
  Flower: flower,
  GreenArrows: greenArrows,
  RedArrows: redArrows,
  Star: star,
};

export const glyphs: Record<Glyph, string> = {
  Block: block,
  Purse: purse,
  Straighten: straighten,
  Turn: turn,
};
