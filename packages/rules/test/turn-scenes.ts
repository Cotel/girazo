import { assert } from "@effect/vitest";
import { Array, Option } from "effect";

import * as Card from "../src/card.ts";
import type * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import {
  brokenRules,
  describePlayed,
  gainOf,
  lay,
  movesOf,
  POINTS_ONLY,
} from "./turn-steps.ts";
import type { Look, Played } from "./turn-steps.ts";

export const { literals: kinds } = Card.KindSchema;

const booleans = [true, false];

const ice = [Option.none(), Option.some({ through: 1 })];

const upright: Look = {
  isEphemeral: false,
  isLocked: false,
  kind: "Star",
  maybeFreeze: Option.none(),
  upright: true,
};

const tilted: Look = { ...upright, upright: false };

/** A kind of card in every pose it can take. */
export const looksOf = (kind: Card.Kind): readonly Look[] =>
  Array.flatMap(booleans, (isUpright) =>
    Array.flatMap(booleans, (isLocked) =>
      Array.flatMap(booleans, (isEphemeral) =>
        Array.map(ice, (maybeFreeze) => ({
          isEphemeral,
          isLocked,
          kind,
          maybeFreeze,
          upright: isUpright,
        }))
      )
    )
  );

const stars = (amount: number, look: Look) =>
  amount === 0 ? [] : Array.replicate(look, amount);

/**
 * They act on what happens to others, so a Star cannot stand for them. Between
 * them they see every happening, and Yoyo makes the most of them.
 */
const watchers = Array.map(
  ["Bell", "Igloo", "Lantern", "Yoyo"] as const,
  (kind) => ({ ...upright, kind })
);

const watcherCompanies = Array.flatMap(watchers, (watcher) => {
  const tiltedWatcher = { ...watcher, upright: false };

  return [
    [watcher],
    [tiltedWatcher],
    stars(Round.CAPACITY - 2, watcher),
    stars(Round.CAPACITY - 2, tiltedWatcher),
  ];
});

/** As much as one move can set off: every Yoyo follows, and the Bells ring. */
const chain = [
  ...stars(3, { ...tilted, kind: "Yoyo" }),
  ...stars(2, { ...tilted, kind: "Bell" }),
  { ...tilted, kind: "Igloo" as const },
  { ...upright, kind: "Lantern" as const },
];

const oneOfEach: readonly Look[] = [
  { ...tilted, kind: "Yoyo" },
  { ...tilted, kind: "Bell" },
  { ...tilted, kind: "Igloo" },
  { ...upright, kind: "Lantern" },
];

const starCompanies = Array.flatMap(
  Array.range(0, Round.CAPACITY - 1),
  (size) =>
    Array.flatMap(Array.range(0, size), (standing) => {
      const company = [
        ...stars(standing, upright),
        ...stars(size - standing, tilted),
      ];

      return [
        company,
        Array.map(company, (look) => ({ ...look, isLocked: true })),
      ];
    })
);

export const companies = [...starCompanies, ...watcherCompanies, chain];

/** From no more cards to a full table, once the card and its target are in. */
export const fewCompanies = [
  // A whole chain has too many ways to pay Sprout with it.
  oneOfEach,
  stars(Round.CAPACITY - 2, { ...tilted, kind: "Yoyo" }),
  [],
  stars(1, upright),
  stars(3, tilted),
  stars(Round.CAPACITY - 2, upright),
  stars(Round.CAPACITY - 2, tilted),
];

const SOURCE = Card.IdSchema.make(0);

const isBySource = (move: Move.Move) => "card" in move && move.card === SOURCE;

/** Doubling once per lap, far above any limit that makes sense. */
const LAPS = 8;

const multipliersAfter = (known: readonly number[]) =>
  Array.dedupe([
    ...known,
    ...Array.flatMap(known, (multiplier) =>
      Array.flatMap(kinds, (kind) =>
        Array.map(
          [...movesOf(lay([{ ...upright, kind }, tilted], { multiplier }))],
          ({ step }) => step.round.multiplier
        )
      )
    ),
  ]);

const allMultipliers = (
  known: readonly number[],
  laps: number
): readonly number[] => {
  const next = multipliersAfter(known);

  if (next.length === known.length) {
    return known;
  }

  if (laps === 0) {
    throw new Error(
      `The multiplier has no limit (${Array.join(Array.map(next, String), ", ")}): some turns would never end`
    );
  }

  return allMultipliers(next, laps - 1);
};

/** Every value the multiplier takes in a turn, which starts at 1. */
export const multipliers = () => allMultipliers([1], LAPS);

const RICH = 1_000_000;

const near = {
  gone: 0,
  points: RICH,
  prices: [1, 2, 3, POINTS_ONLY - 2, POINTS_ONLY - 1, POINTS_ONLY],
};

/** `gone`: cards tilted this turn that have left the table. */
const far = { gone: 40, points: 2 * RICH, prices: [1000] };

export const assertKeepsRules = (played: Played) => {
  const broken = brokenRules(played);

  if (Array.isReadonlyArrayNonEmpty(broken)) {
    assert.fail(
      `Broken: ${Array.join(broken, ", ")}\n  ${describePlayed(played)}`
    );
  }
};

/**
 * Plays the first card of each table in every way. A score that grew with the
 * price, with the points or with the cards of the turn would be higher far than
 * near. What Lightning counts is left out: `brokenRules` keeps it in check.
 */
export const checkTables = (
  edition: Round.Edition,
  tables: readonly (readonly Look[])[],
  pileSizes: readonly number[]
) => {
  const multiplier = Math.max(...multipliers());
  const seen = new Set<Move.Move["_tag"]>();

  const highestGain = ({ gone, points, prices }: typeof near) => {
    let highest = 0;

    for (const table of tables) {
      for (const price of prices) {
        for (const size of pileSizes) {
          const drawPile = Array.map(stars(size, upright), ({ kind }) => kind);
          const arrivals = table.length + gone;

          const round = lay(table, {
            arrivals,
            drawPile,
            edition,
            multiplier,
            points,
            price,
            // Far away, every card there has been counts for Lightning.
            turnedCards:
              gone === 0
                ? []
                : Array.makeBy(arrivals, (id) => Card.IdSchema.make(id)),
          });

          for (const played of movesOf(round, isBySource)) {
            assertKeepsRules(played);
            highest = Math.max(highest, gainOf(played));
            seen.add(played.move._tag);
          }
        }
      }
    }

    return highest;
  };

  return { far: highestGain(far), near: highestGain(near), seen };
};
