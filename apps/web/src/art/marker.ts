import { Array } from "effect";

export type Point = readonly [x: number, y: number];

export interface Stroke {
  readonly color: string;
  readonly seed: number;
  readonly width: number;
  readonly wobble?: number;
}

const hash = (value: number, seed: number) => {
  const raw = Math.sin(value * 127.1 + seed * 311.7) * 43_758.5453;

  return raw - Math.floor(raw);
};

/** Ruido suave entre -1 y 1: el mismo para la misma semilla. */
export const noise = (at: number, seed: number) => {
  const cell = Math.floor(at);
  const part = at - cell;
  const eased = part * part * (3 - 2 * part);

  const from = hash(cell, seed);
  const to = hash(cell + 1, seed);

  return (from + (to - from) * eased) * 2 - 1;
};

const between = (from: Point, to: Point, spacing: number): readonly Point[] => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const steps = Math.max(1, Math.ceil(length / spacing));

  return Array.makeBy(steps, (step): Point => [
    from[0] + ((to[0] - from[0]) * step) / steps,
    from[1] + ((to[1] - from[1]) * step) / steps,
  ]);
};

const resample = (
  points: readonly Point[],
  spacing: number
): readonly Point[] => {
  const inner: readonly Point[] = Array.flatMap(
    Array.zip(points, Array.drop(points, 1)),
    ([from, to]: readonly [Point, Point]) => between(from, to, spacing)
  );

  return [...inner, ...Array.takeRight(points, 1)];
};

/** Un trazo de rotulador: tiembla un poco y cambia de grosor. */
export const stroke = (
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  { color, seed, width, wobble = width * 0.22 }: Stroke
) => {
  const spacing = Math.max(1, width / 6);

  context.fillStyle = color;
  context.beginPath();

  for (const [index, [x, y]] of resample(points, spacing).entries()) {
    const along = (index * spacing) / (width * 1.6);
    const radius = (width / 2) * (1 + noise(along * 0.8, seed + 9) * 0.16);
    const left = x + noise(along, seed) * wobble;
    const top = y + noise(along, seed + 5) * wobble;

    context.moveTo(left + radius, top);
    context.arc(left, top, radius, 0, Math.PI * 2);
  }

  context.fill();
};

/** El borde irregular de una forma cerrada, para rellenarla. */
export const fill = (
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  { color, seed, wobble }: { color: string; seed: number; wobble: number }
) => {
  context.fillStyle = color;
  context.beginPath();

  for (const [index, [x, y]] of resample(points, 6).entries()) {
    context.lineTo(
      x + noise(index / 5, seed) * wobble,
      y + noise(index / 5, seed + 5) * wobble
    );
  }

  context.closePath();
  context.fill();
};

export const arc = (
  [centerX, centerY]: Point,
  [radiusX, radiusY]: Point,
  [from, to]: Point
): readonly Point[] =>
  Array.makeBy(33, (step) => {
    const angle = from + ((to - from) * step) / 32;

    return [
      centerX + Math.cos(angle) * radiusX,
      centerY + Math.sin(angle) * radiusY,
    ];
  });

export const rectangle = (
  [centerX, centerY]: Point,
  [width, height]: Point,
  corner = 0
): readonly Point[] => {
  const left = centerX - width / 2;
  const right = centerX + width / 2;
  const top = centerY - height / 2;
  const bottom = centerY + height / 2;

  return [
    [left + corner, top],
    [right - corner, top],
    [right, top + corner],
    [right, bottom - corner],
    [right - corner, bottom],
    [left + corner, bottom],
    [left, bottom - corner],
    [left, top + corner],
    [left + corner, top],
  ];
};
