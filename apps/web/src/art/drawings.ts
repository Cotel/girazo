import type * as Card from "@girazo/rules/card";

import spider from "./svg/arana.svg";
import arch from "./svg/arco.svg";
import mouth from "./svg/boca.svg";
import greenArrows from "./svg/brote.svg";
import cherry from "./svg/cereza.svg";
import clone from "./svg/clon.svg";
import freezeRound from "./svg/congelar-ronda.svg";
import freeze from "./svg/congelar.svg";
import straighten from "./svg/enderezar.svg";
import spiral from "./svg/espiral.svg";
import star from "./svg/estrella.svg";
import flower from "./svg/flor.svg";
import turn from "./svg/girar.svg";
import redArrows from "./svg/llama.svg";
import rain from "./svg/lluvia.svg";
import moon from "./svg/luna.svg";
import butterfly from "./svg/mariposa.svg";
import pile from "./svg/mazo.svg";
import coin from "./svg/moneda.svg";
import mountain from "./svg/montana.svg";
import spring from "./svg/muelle.svg";
import cloud from "./svg/nube.svg";
import eye from "./svg/ojo.svg";
import wave from "./svg/ola.svg";
import placeTurned from "./svg/poner-girada.svg";
import place from "./svg/poner.svg";
import remove from "./svg/quitar.svg";
import lightning from "./svg/rayo.svg";
import hourglass from "./svg/reloj.svg";
import sun from "./svg/sol.svg";
import wind from "./svg/viento.svg";

export const pictures: Record<Card.Kind, string> = {
  Arch: arch,
  Butterfly: butterfly,
  Cherry: cherry,
  Cloud: cloud,
  Eye: eye,
  Flower: flower,
  GreenArrows: greenArrows,
  Lightning: lightning,
  Moon: moon,
  Mountain: mountain,
  Mouth: mouth,
  Rain: rain,
  RedArrows: redArrows,
  Spring: spring,
  Wind: wind,
  Spider: spider,
  Spiral: spiral,
  Star: star,
  Sun: sun,
  Wave: wave,
};

/** The small signs that costs and effects are written with. */
export const glyphs = {
  Freeze: freeze,
  Clone: clone,
  Ephemeral: hourglass,
  FreezeRound: freezeRound,
  Pile: pile,
  Place: place,
  PlaceTurned: placeTurned,
  Purse: coin,
  Remove: remove,
  Straighten: straighten,
  Turn: turn,
};

export type Glyph = keyof typeof glyphs;
