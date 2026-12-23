import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";

import * as Card from "../src/card.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import {
  assertKeepsRules,
  checkTables,
  companies,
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

const GROWS = "What a move scores grows with the price or with the points";

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ maximum, minimum }));

const LookSchema = Schema.Struct({
  isEphemeral: Schema.Boolean,
  isFrozen: Schema.Boolean,
  isLocked: Schema.Boolean,
  kind: Card.KindSchema,
  upright: Schema.Boolean,
});

const TableSchema = Schema.Struct({
  drawPile: Schema.Array(Card.KindSchema).check(Schema.isMaxLength(3)),
  looks: Schema.Array(LookSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(Round.CAPACITY)
  ),
  multiplier: Schema.Literals(multipliers()),
  points: between(0, 60),
  price: between(1, 14),
});

describe("every turn ends, because", () => {
  it(
    "each card keeps to the rules that end it, in any company",
    () => {
      const tables = Array.flatMap(kinds, (kind) =>
        Array.flatMap(looksOf(kind), (look) =>
          Array.map(companies, (company) => [look, ...company])
        )
      );

      const { far, near, seen } = checkTables(tables, [0, 1, 3]);

      assert.isAtMost(far, near, GROWS);

      assert.sameMembers(
        [
          ...seen,
          "AddCard",
          "EndTurn",
          "RemoveCard",
          "RenewOffer",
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
    ([{ looks, ...changes }]) => {
      const round = lay(
        Array.map(looks, ({ isFrozen, ...look }) => ({
          ...look,
          maybeFreeze: isFrozen ? Option.some({ through: 1 }) : Option.none(),
        })),
        changes
      );

      for (const played of movesOf(round)) {
        assertKeepsRules(played);
        assert.isTrue(isSameAmongStars(played), describePlayed(played));
      }
    },
    { arbitrary: { runs: 3000, seed: 1 }, timeout: TIMEOUT }
  );

  // A new field may change what a move does: vary it in these checks, then
  // add it here.
  it("rounds and cards have no field that these checks leave out", () => {
    assert.sameMembers(Object.keys(Round.RoundSchema.fields), [
      "arrivals",
      "drawPile",
      "edition",
      "multiplier",
      "phase",
      "points",
      "price",
      "table",
      "turn",
    ]);

    assert.sameMembers(Object.keys(Card.CardSchema.fields), [
      "id",
      "isEphemeral",
      "isLocked",
      "kind",
      "maybeFreeze",
      "upright",
    ]);
  });
});
