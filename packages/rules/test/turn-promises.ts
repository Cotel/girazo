import { assert, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import {
  assertKeepsRules,
  checkTables,
  companies,
  fewCompanies,
  kinds,
  looksOf,
  multipliers,
} from "./turn-scenes.ts";
import {
  describePlayed,
  isSameAmongStars,
  lay,
  movesOf,
} from "./turn-steps.ts";

const TIMEOUT = 120_000;

const GROWS =
  "What a move scores grows with the price, with the points or with the cards of the turn";

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ maximum, minimum }));

const LookSchema = Schema.Struct({
  isEphemeral: Schema.Boolean,
  isFrozen: Schema.Boolean,
  isLocked: Schema.Boolean,
  /** Tilted this turn, however it stands now. */
  isOfTheTurn: Schema.Boolean,
  kind: Card.KindSchema,
  upright: Schema.Boolean,
});

const TableSchema = Schema.Struct({
  drawPile: Schema.Array(Card.KindSchema).check(Schema.isMaxLength(3)),
  /** Cards tilted this turn that have left the table. */
  gone: between(0, 12),
  looks: Schema.Array(LookSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(Round.CAPACITY)
  ),
  multiplier: Schema.Literals(multipliers()),
  points: between(0, 60),
  price: between(1, 14),
});

/** Each card, and any mix of them, with the rules of an edition. */
export const checkEveryCard = (edition: Round.Edition) => {
  it(
    "each card keeps to the rules that end it, in any company",
    () => {
      const tables = Array.flatMap(kinds, (kind) =>
        Array.flatMap(looksOf(kind), (look) =>
          Array.map(companies, (company) => [look, ...company])
        )
      );

      const { far, near, seen } = checkTables(edition, tables, [0, 1, 3]);

      assert.isAtMost(far, near, GROWS);

      assert.sameMembers(
        [
          ...seen,
          "AddCard",
          "EndTurn",
          "RemoveCard",
          "RenewOffer",
          "SkipCard",
          "StraightenFree",
        ],
        Object.keys(Move.MoveSchema.cases),
        "This check does not know every kind of move"
      );
    },
    TIMEOUT
  );

  it.prop(
    "any mix of cards keeps to them, and those that take no part count alike",
    [TableSchema],
    ([{ gone, looks, ...changes }]) => {
      const ids = Array.makeBy(looks.length + gone, (id) =>
        Card.IdSchema.make(id)
      );

      const round = lay(
        Array.map(looks, ({ isFrozen, isOfTheTurn: _isCounted, ...look }) => ({
          ...look,
          maybeFreeze: isFrozen ? Option.some({ through: 1 }) : Option.none(),
        })),
        {
          ...changes,
          arrivals: looks.length + gone,
          edition,
          turnedCards: Array.filter(
            ids,
            (id) => id >= looks.length || looks[id]?.isOfTheTurn === true
          ),
        }
      );

      for (const played of movesOf(round)) {
        assertKeepsRules(played);
        assert.isTrue(isSameAmongStars(played), describePlayed(played));
      }
    },
    { arbitrary: { runs: 3000, seed: 1 }, timeout: TIMEOUT }
  );
};

const targets = Array.flatMap(kinds, (kind) => looksOf(kind));

/** Each card that chooses others, whatever it chooses. */
export const checkEveryTarget = (edition: Round.Edition) => {
  it.each(Array.filter(kinds, Card.hasTargets))(
    "%s keeps to the rules that end it, whatever it is aimed at",
    (kind) => {
      const tables = Array.flatMap(Array.take(looksOf(kind), 1), (look) =>
        Array.flatMap(targets, (target) =>
          Array.map(fewCompanies, (company) => [look, target, ...company])
        )
      );

      const { far, near } = checkTables(edition, tables, [0]);

      assert.isAtMost(far, near, GROWS);
    },
    TIMEOUT
  );
};
