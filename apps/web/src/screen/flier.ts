import { gsap } from "gsap";

import { element } from "./element.ts";
import type * as Marks from "./marks.ts";

/** On arrival the figure is already smaller than those on the scoreboard. */
const ARRIVES_AT = 0.3;

export interface Flier {
  readonly remove: () => void;
}

/**
 * A figure that flies above everything. It is an element and not a PixiJS
 * drawing because the canvas is behind the scoreboard, which would cover it on
 * arrival.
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
    // A different pace across than down: the path becomes a curve.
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
