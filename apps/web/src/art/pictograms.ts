import type * as Card from "@girazo/rules/card";
import { Array } from "effect";

import * as Marker from "./marker.ts";
import { palette } from "./palette.ts";

export const SIZE = 320;

const LINE = 17;

const middle: Marker.Point = [SIZE / 2, SIZE / 2];

const draw = (
  context: CanvasRenderingContext2D,
  points: readonly Marker.Point[],
  seed: number,
  width = LINE
) => {
  Marker.stroke(context, points, { color: palette.ink, seed, width });
};

const arrowHead = (
  context: CanvasRenderingContext2D,
  [x, y]: Marker.Point,
  angle: number
) => {
  const side = (turn: number): Marker.Point => [
    x + Math.cos(angle + turn) * 44,
    y + Math.sin(angle + turn) * 44,
  ];

  draw(context, [side(2.5), [x, y], side(-2.5)], angle * 7 + 3);
};

/** Rayitas sueltas alrededor, como en el cartel. */
const flicks = (context: CanvasRenderingContext2D) => {
  const marks: readonly (readonly [Marker.Point, Marker.Point])[] = [
    [
      [30, 44],
      [48, 66],
    ],
    [
      [62, 22],
      [70, 48],
    ],
    [
      [292, 46],
      [270, 64],
    ],
    [
      [256, 18],
      [246, 44],
    ],
  ];

  for (const [index, mark] of marks.entries()) {
    draw(context, mark, 40 + index, 6);
  }
};

const star = (context: CanvasRenderingContext2D) => {
  draw(context, Marker.arc(middle, [84, 84], [-1.2, 5.3]), 11, 20);
  draw(context, Marker.arc(middle, [70, 72], [2, 4.6]), 14, 5);
  Marker.sparkle(context, middle, { color: palette.ink, radius: 54 });
};

const lid = (up: number): readonly Marker.Point[] =>
  Array.makeBy(25, (step) => {
    const across = step / 24;

    return [38 + 244 * across, 172 - up * Math.sin(across * Math.PI) * 74];
  });

const eye = (context: CanvasRenderingContext2D) => {
  draw(context, lid(1), 21);
  draw(context, lid(-1), 22);
  draw(context, Marker.arc([160, 172], [30, 30], [0, 6.4]), 23, 16);

  const lashes: readonly (readonly [Marker.Point, Marker.Point])[] = [
    [
      [78, 74],
      [94, 98],
    ],
    [
      [160, 44],
      [160, 78],
    ],
    [
      [242, 74],
      [226, 98],
    ],
  ];

  for (const [index, lash] of lashes.entries()) {
    draw(context, lash, 24 + index, 14);
  }
};

const flower = (context: CanvasRenderingContext2D) => {
  const petals: readonly (readonly [Marker.Point, Marker.Point])[] = [
    [
      [138, 84],
      [84, 44],
    ],
    [
      [238, 134],
      [44, 84],
    ],
    [
      [182, 236],
      [84, 44],
    ],
    [
      [82, 184],
      [44, 84],
    ],
  ];

  for (const [index, [center, size]] of petals.entries()) {
    draw(context, Marker.rectangle(center, size), 31 + index, 14);
  }

  Marker.sparkle(context, middle, { color: palette.ink, radius: 32 });
};

const redArrows = (context: CanvasRenderingContext2D) => {
  draw(
    context,
    [
      [64, 206],
      [70, 152],
      [90, 102],
      [122, 62],
    ],
    41
  );
  arrowHead(context, [124, 60], -0.9);
  draw(
    context,
    [
      [184, 220],
      [190, 160],
      [212, 104],
      [248, 58],
    ],
    42
  );
  arrowHead(context, [250, 56], -0.9);
  Marker.sparkle(context, [150, 246], { color: palette.ink, radius: 42 });
  draw(
    context,
    [
      [62, 262],
      [92, 256],
    ],
    43,
    12
  );
};

const arch = (context: CanvasRenderingContext2D) => {
  draw(context, Marker.arc([158, 176], [110, 116], [3.3, 6]), 51);
  arrowHead(context, [266, 152], 1.25);
  draw(context, Marker.rectangle([158, 234], [128, 62]), 52, 15);
  draw(
    context,
    [
      [102, 262],
      [214, 208],
    ],
    53,
    12
  );
};

const greenArrows = (context: CanvasRenderingContext2D) => {
  draw(
    context,
    [
      [84, 176],
      [106, 62],
    ],
    61
  );
  arrowHead(context, [106, 58], -1.35);
  draw(
    context,
    [
      [196, 178],
      [250, 62],
    ],
    62
  );
  arrowHead(context, [252, 58], -1.1);
  draw(context, Marker.rectangle([110, 238], [76, 66]), 63, 14);
  draw(context, Marker.rectangle([206, 238], [76, 66]), 64, 14);
  draw(
    context,
    [
      [124, 206],
      [194, 270],
    ],
    65,
    14
  );
  draw(
    context,
    [
      [194, 206],
      [124, 270],
    ],
    66,
    14
  );
};

const pictograms: Record<
  Card.Kind,
  { color: string; draw: (context: CanvasRenderingContext2D) => void }
> = {
  Arch: { color: palette.violet, draw: arch },
  Eye: { color: palette.gold, draw: eye },
  Flower: { color: palette.teal, draw: flower },
  GreenArrows: { color: palette.teal, draw: greenArrows },
  RedArrows: { color: palette.coral, draw: redArrows },
  Star: { color: palette.coral, draw: star },
};

export const colorOf = (kind: Card.Kind) => pictograms[kind].color;

export const paint = (context: CanvasRenderingContext2D, kind: Card.Kind) => {
  const pictogram = pictograms[kind];

  Marker.patch(context, [164, 166], {
    color: pictogram.color,
    seed: kind.length,
    size: 206,
  });
  flicks(context);
  pictogram.draw(context);
};
