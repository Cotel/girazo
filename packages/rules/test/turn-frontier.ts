import { Array, Option, Order } from "effect";

import * as Card from "../src/card.ts";
import * as Round from "../src/round.ts";
import {
  isMidway,
  keepBest,
  rankOf,
  remembered,
  rememberedGone,
} from "./best-score.ts";
import { rankQueue } from "./rank-queue.ts";

const read = (key: string, index: number) => {
  const code = key.codePointAt(index);

  if (code === undefined) {
    throw new Error("Incomplete table key");
  }

  return code;
};

/** What a key says before its cards. */
const HEAD = 5;

/** The looks of a card come first in its code, then what it did this turn. */
const FLAGS = 8;

/** The table a key stands for, whatever was tilted to get there. */
const tableIn = (key: string) =>
  String.fromCodePoint(
    ...Array.makeBy(key.length - HEAD, (index) =>
      Math.floor(read(key, HEAD + index) / FLAGS)
    ),
    ...Array.map(Array.range(0, 2), (index) => read(key, index))
  );

interface Layer {
  /** Whole rounds: a key has no room for what is still to score. */
  readonly choosing: Map<string, Round.Round>;
  readonly tables: Map<string, number>;
}

const emptyLayer = (): Layer => ({ choosing: new Map(), tables: new Map() });

// A single Moon turn reaches 34 million tables. Keep one character per card
// and rebuild the round only when its rank comes up. IDs are local to a table.
export const turnFrontier = (start: Round.Round) => {
  const queue = rankQueue<Layer>();
  const poses = new Map<string, number>();
  const templates: Card.Card[][] = [];

  /** Lightning tells apart equal tables, by what was tilted to get there. */
  const hasMemory =
    !Round.hasLocks(start) &&
    Array.contains(
      [...start.drawPile, ...Array.map(start.table, ({ kind }) => kind)],
      "Lightning"
    );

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

  const keepTable = (tables: Map<string, number>, round: Round.Round) => {
    const { phase, table, price, drawPile, multiplier, points } = round;
    const source = isMidway(phase) ? phase.source : -1;

    const paidWith = Round.PhaseSchema.guards.Straightening(phase)
      ? phase.paidWith
      : [];

    const counted = remembered(round);

    const codes = Array.map(
      table,
      (card) =>
        FLAGS * codeOf(card) +
        4 * Number(Array.contains(counted, card.id)) +
        2 * Number(Array.contains(paidWith, card.id)) +
        Number(card.id === source)
    );

    const left = Round.PhaseSchema.guards.Straightening(phase) ? phase.left : 0;

    const key = String.fromCodePoint(
      price,
      drawPile.length,
      multiplier,
      left,
      rememberedGone(round),
      ...Array.sort(codes, Order.Number)
    );

    if ((tables.get(key) ?? -1) < points) {
      tables.set(key, points);
    }
  };

  const keep = (round: Round.Round) => {
    const { choosing, tables } = queue.layerAt(rankOf(round), emptyLayer);

    if (Option.isSome(round.maybeActivation)) {
      keepBest(choosing, round);
    } else {
      keepTable(tables, round);
    }
  };

  const restore = (key: string, points: number): Round.Round => {
    const table: Card.Card[] = [];
    const paidWith: Card.Id[] = [];
    const gone = read(key, 4);

    // Those that left need an identity too: the ones no card on the table has.
    const turnedCards = Array.map(
      Array.take(Array.range(0, gone), gone),
      (index) => Card.IdSchema.make(Round.CAPACITY + index)
    );

    let maybeSource = Option.none<Card.Id>();
    const left = read(key, 3);

    for (let index = HEAD; index < key.length; index += 1) {
      const code = read(key, index);
      const card = templates[Math.floor(code / FLAGS)]?.[table.length];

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

      if (code % FLAGS > 3) {
        turnedCards.push(card.id);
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
      arrivals: Round.CAPACITY + gone,
      drawPile: piles[read(key, 1)] ?? [],
      multiplier: read(key, 2),
      phase,
      points,
      price: read(key, 0),
      table,
      turnedCards,
    };
  };

  return {
    keep,
    /**
     * Hands out the tables, more than once if Lightning tells them apart.
     *
     * @yields {{ isRepeated: boolean, round: Round.Round }} whether its table came up before.
     */
    *visit() {
      for (const { choosing, tables } of queue.visit()) {
        for (const round of choosing.values()) {
          yield { isRepeated: false, round };
        }

        const seen = new Set<string>();

        for (const [key, points] of tables) {
          // A large turn has no memory to spare for a second list of tables.
          const table = hasMemory ? tableIn(key) : key;
          const isRepeated = seen.has(table);

          if (hasMemory) {
            seen.add(table);
          }

          yield { isRepeated, round: restore(key, points) };
        }
      }
    },
  };
};
