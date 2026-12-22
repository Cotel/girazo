import { Array, Number, Order } from "effect";

export const SLOTS = 6;

export interface Slot {
  readonly size: number;
  readonly x: number;
  readonly y: number;
}

const FILL = 0.93;

/** Reparte los seis sitios de la mesa con las cartas lo más grandes posible. */
export const slots = (area: DOMRectReadOnly): readonly Slot[] => {
  const cellFor = (columns: number) =>
    Math.min(area.width / columns, area.height / Math.ceil(SLOTS / columns));

  const columns = Array.max([3, 2, 6], Order.mapInput(Number.Order, cellFor));

  const rows = SLOTS / columns;
  const cell = cellFor(columns);

  const stepX = Math.min(area.width / columns, cell * 1.12);
  const stepY = Math.min(area.height / rows, cell * 1.06);

  return Array.makeBy(SLOTS, (index) => ({
    size: cell * FILL,
    x:
      area.x + area.width / 2 + ((index % columns) - (columns - 1) / 2) * stepX,
    y:
      area.y +
      area.height / 2 +
      (Math.floor(index / columns) - (rows - 1) / 2) * stepY,
  }));
};
