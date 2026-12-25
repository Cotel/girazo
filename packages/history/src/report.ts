import * as Card from "@girazo/rules/card";
import type * as Game from "@girazo/rules/game";
import { Array, Option, Schema } from "effect";

import * as Contract from "./contract.ts";

export const RowSchema = Schema.Union([
  Schema.Struct({
    ...Contract.SnapshotSchema.fields,
    day: Schema.String,
    verification: Schema.Literals(["Verified", "OtherEdition"]),
  }),
  Schema.Struct({
    day: Schema.String,
    marked: Schema.optionalKey(Schema.Boolean),
    verification: Schema.Literal("Invalid"),
    reason: Schema.Literals([
      "IllegalPlay",
      "ResultMismatch",
      "MalformedSnapshot",
    ]),
  }),
]);

export type Row = typeof RowSchema.Type;

export const EditionSchema = Schema.Literals([1, 2, 3, 4, 5, 6]);

export type Edition = typeof EditionSchema.Type;

/** None for a mix of marks that no edition deals, such as one added by hand. */
const latestEditionOf = ({
  removalPricing,
  starterCount,
  topCounts,
}: Game.Game): Option.Option<Edition> => {
  if (starterCount === Card.starterDeck.length && removalPricing === "Rising") {
    return Option.some(topCounts === undefined ? 5 : 6);
  }

  return starterCount === undefined && topCounts === undefined
    ? Option.some(removalPricing === undefined ? 3 : 4)
    : Option.none();
};

/**
 * The rules a game was played with, whatever edition sent it: a tab that
 * reloads sends an unfinished game of an older edition with today's code.
 */
const editionOf = (game: Game.Game): Option.Option<Edition> => {
  if (
    (game.historicalMoves ?? 0) > 0 ||
    (game.movesBeforeLocks ?? 0) > 0 ||
    (game.movesBeforeBubble ?? 0) > 0
  ) {
    return Option.none();
  }

  if (game.rewardCount === Card.RewardSchema.literals.length) {
    return latestEditionOf(game);
  }

  if (game.rewardCount === Card.rewardsBeforePassives.length) {
    return Option.some(2);
  }

  return game.rewardCount === Card.rewardsBeforeShop.length
    ? Option.some(1)
    : Option.none();
};

export const classify = (games: readonly Row[], edition: Edition) => {
  const readable = Array.filter(
    games,
    (game) => game.verification !== "Invalid"
  );

  const checked = Array.filter(
    readable,
    (game) => game.verification === "Verified"
  );

  const known = Array.filter(checked, ({ game }) =>
    Option.isSome(editionOf(game))
  );

  const verified = Array.filter(known, ({ game }) =>
    Option.contains(editionOf(game), edition)
  );

  const invalid = Array.filter(
    games,
    (game) => game.verification === "Invalid"
  ).length;

  return {
    invalid,
    otherEdition:
      games.length - checked.length - invalid + known.length - verified.length,
    legacy: checked.length - known.length,
    verified,
  };
};

export const mean = (values: readonly number[]) =>
  Array.isReadonlyArrayEmpty(values)
    ? null
    : Number(
        (
          Array.reduce(values, 0, (total, n) => total + n) / values.length
        ).toFixed(2)
      );

/** Every offer of the round, in the order they were shown. */
const batches = ({ offer, shop }: Contract.Round) =>
  Array.append(shop?.discarded ?? [], offer);

export const cards = (rounds: readonly Contract.Round[]) => {
  const shown = Array.map(rounds, batches);

  const deepest = Array.reduce(shown, 0, (most, { length }) =>
    Math.max(most, length)
  );

  return Array.map(Card.KindSchema.literals, (kind) => {
    const offeredByBatch = Array.makeBy(
      deepest,
      (index) =>
        Array.filter(shown, (offers) =>
          Array.contains(offers[index] ?? [], kind)
        ).length
    );

    return {
      card: kind,
      offered: Array.reduce(offeredByBatch, 0, (total, n) => total + n),
      offeredByBatch,
      picked: Array.filter(rounds, ({ added }) => added === kind).length,
      removed: Array.filter(rounds, ({ removed }) => removed === kind).length,
    };
  });
};

/** What was done with the money. `null` when no round reached a shop. */
export const shopping = (rounds: readonly Contract.Round[]) => {
  const visits = Array.getSomes(
    Array.map(rounds, ({ removed, shop, skipped, surplus }) =>
      Option.map(Option.fromUndefinedOr(shop), ({ discarded, spent }) => ({
        changes: discarded.length,
        hasRemoved: removed !== undefined,
        hasSkipped: skipped === true,
        spent,
        surplus,
      }))
    )
  );

  if (Array.isReadonlyArrayEmpty(visits)) {
    return null;
  }

  const most = Math.max(...Array.map(visits, ({ changes }) => changes));

  return {
    visits: visits.length,
    visitsByChanges: Array.makeBy(
      most + 1,
      (count) => Array.filter(visits, ({ changes }) => changes === count).length
    ),
    removals: Array.filter(visits, ({ hasRemoved }) => hasRemoved).length,
    skips: Array.filter(visits, ({ hasSkipped }) => hasSkipped).length,
    meanMoney: mean(Array.map(visits, ({ surplus }) => surplus)),
    meanSpent: mean(Array.map(visits, ({ spent }) => spent)),
    meanUnspent: mean(
      Array.map(visits, ({ spent, surplus }) => surplus - spent)
    ),
  };
};
