import { Array, Option, Order } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";
import { isMidway, rankOf } from "./best-score.ts";

const read = (key: string, index: number) => {
  const code = key.codePointAt(index);

  if (code === undefined) {
    throw new Error("Incomplete table key");
  }

  return code;
};

// A single Moon turn reaches 34 million tables. Keep one character per card
// and rebuild the round only when its rank comes up. IDs are local to a table.
export const turnFrontier = (start: Round.Round) => {
  const ranks: (Map<string, number> | undefined)[] = [];
  const poses = new Map<string, number>();
  const templates: Card.Card[][] = [];

  const piles = Array.makeBy(start.drawPile.length + 1, (size) =>
    Array.takeRight(start.drawPile, size)
  );

  const codeOf = (card: Card.Card) => {
    const through = Option.match(card.maybeFreeze, {
      onNone: () => 0,
      onSome: (ice) => (card.isEphemeral ? 1 : ice.through),
    });

    const key = `${card.kind}${card.upright}${card.isEphemeral}${card.isLocked}${through}`;
    const known = poses.get(key);

    if (known !== undefined) {
      return known;
    }

    const code = templates.length;

    templates.push(
      Array.makeBy(Round.CAPACITY, (id) => ({
        ...card,
        id: Card.IdSchema.make(id),
      }))
    );
    poses.set(key, code);

    return code;
  };

  const keep = (round: Round.Round) => {
    const { phase, table, price, drawPile, isDoubling, points } = round;
    const source = isMidway(phase) ? phase.source : -1;

    const paidWith = Round.PhaseSchema.guards.Straightening(phase)
      ? phase.paidWith
      : [];

    const codes = Array.map(
      table,
      (card) =>
        4 * codeOf(card) +
        2 * Number(Array.contains(paidWith, card.id)) +
        Number(card.id === source)
    );

    const left = Round.PhaseSchema.guards.Straightening(phase) ? phase.left : 0;

    const key = String.fromCodePoint(
      price,
      drawPile.length,
      Number(isDoubling),
      left,
      ...Array.sort(codes, Order.Number)
    );

    const rank = rankOf(round);
    const layer = ranks[rank] ?? new Map<string, number>();

    if ((layer.get(key) ?? -1) < points) {
      layer.set(key, points);
    }

    ranks[rank] = layer;
  };

  const restore = (key: string, points: number): Round.Round => {
    const table: Card.Card[] = [];
    const paidWith: Card.Id[] = [];
    let maybeSource = Option.none<Card.Id>();
    const left = read(key, 3);

    for (let index = 4; index < key.length; index += 1) {
      const code = read(key, index);
      const card = templates[Math.floor(code / 4)]?.[table.length];

      if (!card) {
        throw new Error("Missing card template");
      }

      table.push(card);

      if (code % 2 === 1) {
        maybeSource = Option.some(card.id);
      }

      if (code % 4 > 1) {
        paidWith.push(card.id);
      }
    }

    const phase = Option.match(maybeSource, {
      onNone: (): Round.Phase => Round.PhaseSchema.cases.Playing.make({}),
      onSome: (source): Round.Phase =>
        left === 0
          ? Round.PhaseSchema.cases.Aiming.make({ source })
          : Round.PhaseSchema.cases.Straightening.make({
              left,
              paidWith,
              source,
            }),
    });

    return {
      ...start,
      arrivals: table.length,
      drawPile: piles[read(key, 1)] ?? [],
      isDoubling: read(key, 2) === 1,
      phase,
      points,
      price: read(key, 0),
      table,
    };
  };

  return {
    keep,
    *visit() {
      for (const [rank, layer] of ranks.entries()) {
        if (layer) {
          for (const [key, points] of layer) {
            yield restore(key, points);
          }

          ranks[rank] = undefined;
        }
      }
    },
  };
};
