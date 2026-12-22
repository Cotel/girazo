import * as Round from "@girazo/rules/round";
import { Array, Number, Order } from "effect";

export interface Slot {
  readonly size: number;
  readonly x: number;
  readonly y: number;
}

const FILL = 0.93;

/** The usual slots, or the whole table when those are not enough. */
const placesFor = (cards: number) =>
  cards > Round.DEALT ? Round.CAPACITY : Round.DEALT;

/** How much of the deck shows when there is no room for all of it. */
const PEEK = 30;

const PILE_SCALE = 0.8;

const CARD_WIDTH = 0.714;

/** The deck sits to the right of the cards, or peeks in from the edge. */
export const pile = (
  { height, y }: DOMRectReadOnly,
  places: readonly Slot[],
  screenWidth: number
): Slot => {
  const cards = Array.reduce(
    places,
    { right: 0, size: 1 },
    ({ right }, place) => ({
      right: Math.max(right, place.x + place.size / 2),
      size: place.size,
    })
  );

  const size = cards.size * PILE_SCALE;
  const width = size * CARD_WIDTH;
  const whole = cards.right + (screenWidth - cards.right) / 2;
  const hidden = screenWidth + width / 2 - PEEK;

  return {
    size,
    x: screenWidth - cards.right > width * 1.15 ? whole : hidden,
    y: y + height / 2,
  };
};

/** Lays out the slots of the table with the cards as large as possible. */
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
    // The last row can be short: it is centred.
    const inRow = Math.min(columns, places - row * columns);

    return {
      size: cell * FILL,
      x:
        area.x + area.width / 2 + ((index % columns) - (inRow - 1) / 2) * stepX,
      y: area.y + area.height / 2 + (row - (rows - 1) / 2) * stepY,
    };
  });
};
