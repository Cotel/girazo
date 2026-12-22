import * as Round from "@girazo/rules/round";
import { Array, Number, Order } from "effect";

export interface Slot {
  readonly size: number;
  readonly x: number;
  readonly y: number;
}

const FILL = 0.93;

/** Los sitios de siempre, o la mesa entera cuando ya no bastan. */
const placesFor = (cards: number) =>
  cards > Round.DEALT ? Round.CAPACITY : Round.DEALT;

/** Reparte los sitios de la mesa con las cartas lo más grandes posible. */
export const slots = (
  area: DOMRectReadOnly,
  cards: number
): readonly Slot[] => {
  const places = placesFor(cards);

  const cellFor = (columns: number) =>
    Math.min(area.width / columns, area.height / Math.ceil(places / columns));

  const columns = Array.max(
    [3, 2, 5, 6, 9],
    Order.mapInput(Number.Order, cellFor)
  );

  const rows = Math.ceil(places / columns);
  const cell = cellFor(columns);

  const stepX = Math.min(area.width / columns, cell * 1.12);
  const stepY = Math.min(area.height / rows, cell * 1.06);

  return Array.makeBy(places, (index) => {
    const row = Math.floor(index / columns);
    // La última fila puede ir corta: se centra.
    const inRow = Math.min(columns, places - row * columns);

    return {
      size: cell * FILL,
      x:
        area.x + area.width / 2 + ((index % columns) - (inRow - 1) / 2) * stepX,
      y: area.y + area.height / 2 + (row - (rows - 1) / 2) * stepY,
    };
  });
};
