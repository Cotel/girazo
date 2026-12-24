import { Array } from "effect";
import { gsap } from "gsap";
import { Graphics, GraphicsContext } from "pixi.js";
import type { Container } from "pixi.js";

import { palette } from "../art/palette.ts";
import * as Motion from "./motion.ts";

export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Marks are drawn once at this size and then scaled. */
const UNIT = 100;

const TAU = Math.PI * 2;

/** A hand-drawn edge: `reach` gives the radius at each step around. */
const outline = (points: number, reach: (index: number) => number) =>
  Array.flatMap(Array.range(0, points - 1), (index) => {
    const angle = (index / points) * TAU;
    const radius = reach(index) * UNIT;

    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });

const inked = (points: readonly number[]) =>
  new GraphicsContext().poly([...points]).fill("#ffffff");

const splats = [0.86, 1.08, 0.8, 1.2, 0.9, 1, 0.76, 1.14, 0.84, 1.02];

const pictures = {
  /** The blot that shows from under the card. */
  blot: inked(
    outline(60, (index) => {
      const lobe = splats[Math.floor(index / 6)] ?? 1;

      return 0.82 + (lobe - 0.82) * Math.sin(((index % 6) / 6) * Math.PI);
    })
  ),
  drop: new GraphicsContext().circle(0, 0, UNIT).fill("#ffffff"),
  shard: inked([0, -13, 60, -8, 100, 0, 60, 8, 0, 13, -14, 0]),
  /** The four-pointed sparkle from the table mood board. */
  star: inked(outline(8, (index) => (index % 2 === 0 ? 1 : 0.26))),
  /** A swipe of marker, like the one behind each drawing. */
  swash: inked([
    -96, -42, -70, -54, -44, -46, -10, -58, 22, -48, 58, -60, 98, -46, 90, -14,
    102, 8, 90, 34, 96, 52, 52, 46, 20, 58, -14, 48, -48, 60, -76, 48, -102, 54,
    -92, 18, -104, -6,
  ]),
  /** The little ticks around each drawing. */
  tick: inked([0, -9, 46, -13, 96, -7, 100, 3, 50, 12, 2, 10]),
} as const;

export type Picture = keyof typeof pictures;

export const draw = (picture: Picture, size: number, tint: string) => {
  const mark = new Graphics(pictures[picture]);

  mark.scale.set(size / UNIT);
  mark.tint = tint;

  return mark;
};

/** How much a long move has grown: from 0 to 1. */
export type Force = number;

interface Hit extends Spot {
  readonly color: string;
  readonly force: Force;
  readonly size: number;
}

const ICE = "#c9f1ff";

const BRONZE = "#b98a4a";

/** It leaves one place, reaches another and shrinks away. */
const fling = (
  mark: Graphics,
  {
    from,
    lasts,
    to,
  }: { readonly from: Spot; readonly lasts: number; readonly to: Spot }
) => {
  mark.position.set(from.x, from.y);
  gsap
    .timeline({
      onComplete: () => {
        mark.destroy();
      },
    })
    .to(mark, { duration: lasts, ease: "power3.out", x: to.x, y: to.y })
    .to(
      mark.scale,
      { duration: lasts * 0.6, ease: "power2.in", x: 0, y: 0 },
      lasts * 0.4
    );
};

const ring = (
  amount: number,
  place: (part: number, index: number) => readonly [number, number]
) => Array.makeBy(amount, (index) => place(index / amount, index));

const whenMoving =
  <Args extends readonly unknown[]>(act: (...args: Args) => void) =>
  (...args: Args) => {
    if (!Motion.isReduced()) {
      act(...args);
    }
  };

/** Blots, ticks and sparkles: ink that jumps and goes away by itself. */
export const make = ({
  above,
  below,
}: {
  above: Container;
  below: Container;
}) => {
  const blot = ({ color, force, size, x, y }: Hit) => {
    const mark = draw("blot", size * 0.3, color);
    const reach = (size * (0.6 + force * 0.14)) / UNIT;

    mark.position.set(x, y);
    mark.rotation = x + y;
    below.addChild(mark);
    gsap
      .timeline({
        onComplete: () => {
          mark.destroy();
        },
      })
      .to(mark.scale, {
        duration: 0.2,
        ease: "back.out(2)",
        x: reach,
        y: reach,
      })
      .to(mark, { alpha: 0, duration: 0.4, ease: "power1.in" }, 0.16);
  };

  const drops = ({ color, force, size, x, y }: Hit, amount: number) => {
    for (const [angle, far] of ring(amount, (_part, index) => [
      index * 2.4 + x,
      size * (0.66 + (index % 5) * 0.12) * (1 + force * 0.35),
    ])) {
      const mark = draw(
        "drop",
        size * (0.014 + (Math.round(far) % 4) * 0.009),
        Math.round(far) % 3 === 0 ? palette.cream : color
      );

      below.addChild(mark);
      fling(mark, {
        from: { x, y },
        lasts: 0.55,
        to: { x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far },
      });
    }
  };

  const rays = (
    { size, x, y }: Pick<Hit, "size" | "x" | "y">,
    {
      amount,
      color,
      fan = TAU,
      length,
      picture,
      start,
    }: {
      amount: number;
      color: string;
      fan?: number;
      length: number;
      picture: Picture;
      start: number;
    }
  ) => {
    for (const [angle] of ring(amount, (part) => [start + part * fan, 0])) {
      const mark = draw(picture, size * length, color);

      const at = (far: number) => ({
        x: x + Math.cos(angle) * size * far,
        y: y + Math.sin(angle) * size * far,
      });

      mark.rotation = angle;
      below.addChild(mark);
      fling(mark, { from: at(0.46), lasts: 0.42, to: at(0.64) });
    }
  };

  const spark = ({
    color,
    from,
    lasts,
    size,
    to,
  }: {
    color: string;
    from: Spot;
    lasts: number;
    size: number;
    to: Spot;
  }) => {
    const mark = draw("star", size, color);
    const path = { part: 0 };
    const bend = Math.min(90, Math.hypot(to.x - from.x, to.y - from.y) * 0.3);

    mark.position.set(from.x, from.y);
    above.addChild(mark);
    gsap.to(path, {
      duration: lasts,
      ease: "power1.in",
      onComplete: () => {
        mark.destroy();
      },
      onUpdate: () => {
        const { part } = path;

        mark.position.set(
          from.x + (to.x - from.x) * part,
          from.y + (to.y - from.y) * part - Math.sin(part * Math.PI) * bend
        );
        mark.rotation = part * 3;
      },
      part: 1,
    });
  };

  const burst = (
    { x, y }: Spot,
    {
      amount,
      colors,
      reach,
      size,
    }: {
      amount: number;
      colors: readonly string[];
      reach: number;
      size: number;
    }
  ) => {
    for (const [angle, far] of ring(amount, (part, index) => [
      part * TAU + index * 0.4,
      reach * (0.5 + (index % 4) * 0.17),
    ])) {
      const mark = draw(
        Math.round(far) % 3 === 0 ? "drop" : "star",
        size * (0.6 + (Math.round(far) % 3) * 0.3),
        colors[Math.round(far) % colors.length] ?? palette.cream
      );

      above.addChild(mark);
      fling(mark, {
        from: { x, y },
        lasts: 0.8,
        to: { x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far },
      });
    }
  };

  return {
    /** Coloured sparkles: goal reached, round or game won. */
    burst: whenMoving(burst),
    /** A card arriving from the deck or settling. */
    dust: whenMoving((hit: Hit) => {
      drops(hit, 7);
    }),
    /** A lock snapping shut: ink all round. */
    clamp: whenMoving((hit: Omit<Hit, "color">) => {
      blot({ ...hit, color: BRONZE });
      rays(hit, {
        amount: 12,
        color: palette.ink,
        length: 0.2,
        picture: "tick",
        start: 0.3,
      });
      drops({ ...hit, color: BRONZE }, 8);
    }),
    /** A card reacting to another: ink of its own colour. */
    cheer: whenMoving((hit: Hit) => {
      blot(hit);
      drops(hit, 8);
      rays(hit, {
        amount: 8,
        color: hit.color,
        length: 0.13,
        picture: "tick",
        start: hit.x,
      });
    }),
    frost: whenMoving((hit: Omit<Hit, "color">) => {
      rays(hit, {
        amount: 10,
        color: ICE,
        length: 0.2,
        picture: "shard",
        start: 0.3,
      });
      drops({ ...hit, color: ICE }, 6);
    }),
    /** A card landing tilted: the hardest hit. */
    impact: whenMoving((hit: Hit) => {
      blot(hit);
      drops(hit, 10 + Math.round(hit.force * 8));
      rays(hit, {
        amount: 7 + Math.round(hit.force * 5),
        color: palette.cream,
        length: 0.1 + hit.force * 0.07,
        picture: "tick",
        start: hit.x,
      });
    }),
    /** A card standing up: ticks going upwards. */
    lift: whenMoving((hit: Hit) => {
      drops(hit, 5);
      rays(hit, {
        amount: 5,
        color: palette.teal,
        fan: Math.PI,
        length: 0.13,
        picture: "tick",
        start: -Math.PI * 0.9,
      });
    }),
    spark: whenMoving(spark),
  };
};

export type Marks = ReturnType<typeof make>;
