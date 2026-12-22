import { gsap } from "gsap";

import { element } from "./element.ts";
import type * as Marks from "./marks.ts";

/** Al llegar, la cifra ya es más pequeña que las del marcador. */
const ARRIVES_AT = 0.3;

export interface Flier {
  readonly remove: () => void;
}

/**
 * Una cifra que viaja por encima de todo. Es un elemento y no un dibujo de
 * PixiJS porque el lienzo queda detrás del marcador, y se la taparía al llegar.
 */
export const launch = (
  timeline: gsap.core.Timeline,
  {
    at,
    color,
    from,
    lasts,
    size,
    text,
    to,
  }: {
    readonly at: number;
    readonly color: string;
    readonly from: Marks.Spot;
    readonly lasts: number;
    readonly size: number;
    readonly text: string;
    readonly to: () => Marks.Spot;
  }
): Flier => {
  const node = element("span", "flier", text);

  node.setAttribute("aria-hidden", "true");
  node.style.color = color;
  node.style.fontSize = `${size}px`;
  document.body.append(node);
  gsap.set(node, { x: from.x, xPercent: -50, y: from.y, yPercent: -50 });

  timeline
    .set(node, { visibility: "visible" }, at)
    // Distinto ritmo a lo ancho que a lo alto: sale una curva.
    .to(node, { duration: lasts, ease: "sine.inOut", x: () => to().x }, at)
    .to(node, { duration: lasts, ease: "power1.in", y: () => to().y }, at)
    .to(node, { duration: lasts, ease: "power1.in", scale: ARRIVES_AT }, at)
    .set(node, { visibility: "hidden" }, at + lasts);

  return {
    remove: () => {
      gsap.killTweensOf(node);
      node.remove();
    },
  };
};
