import type * as Card from "@girazo/rules/card";

import spider from "./svg/arana.svg";
import arch from "./svg/arco.svg";
import scales from "./svg/balanza.svg";
import mouth from "./svg/boca.svg";
import greenArrows from "./svg/brote.svg";
import bell from "./svg/campana.svg";
import lock from "./svg/candado.svg";
import cherry from "./svg/cereza.svg";
import spark from "./svg/chispa.svg";
import clone from "./svg/clon.svg";
import freeze from "./svg/congelar.svg";
import upright from "./svg/de-pie.svg";
import straighten from "./svg/enderezar.svg";
import broom from "./svg/escoba.svg";
import spiral from "./svg/espiral.svg";
import star from "./svg/estrella.svg";
import unlitLantern from "./svg/farol-apagado.svg";
import lantern from "./svg/farol.svg";
import flower from "./svg/flor.svg";
import heron from "./svg/garza.svg";
import turn from "./svg/girar.svg";
import igloo from "./svg/iglu.svg";
import redArrows from "./svg/llama.svg";
import key from "./svg/llave.svg";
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
import top from "./svg/peonza.svg";
import bubble from "./svg/pompa.svg";
import placeTurned from "./svg/poner-girada.svg";
import place from "./svg/poner.svg";
import remove from "./svg/quitar.svg";
import lightning from "./svg/rayo.svg";
import hourglass from "./svg/reloj.svg";
import sun from "./svg/sol.svg";
import trident from "./svg/tridente.svg";
import wind from "./svg/viento.svg";
import yoyo from "./svg/yoyo.svg";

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
  Broom: broom,
  Bubble: bubble,
  Heron: heron,
  Key: key,
  Scales: scales,
  Spark: spark,
  Top: top,
  Trident: trident,
  Bell: bell,
  Lantern: lantern,
  Yoyo: yoyo,
  Igloo: igloo,
};

/** How it looks tilted, for a card that shows whether it is working. */
export const tiltedPictures = {
  Lantern: unlitLantern,
} satisfies Partial<Record<Card.Kind, string>>;

/** The small signs that costs and effects are written with. */
export const glyphs = {
  Freeze: freeze,
  Clone: clone,
  Ephemeral: hourglass,
  Lock: lock,
  Pile: pile,
  Place: place,
  PlaceTurned: placeTurned,
  Purse: coin,
  Remove: remove,
  Straighten: straighten,
  Turn: turn,
  Upright: upright,
};

export type Glyph = keyof typeof glyphs;
