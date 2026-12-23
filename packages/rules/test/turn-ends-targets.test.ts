import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import * as Card from "../src/card.ts";
import { checkTables, fewCompanies, kinds, looksOf } from "./turn-scenes.ts";

const targets = Array.flatMap(kinds, (kind) => looksOf(kind));

describe("every turn ends, because", () => {
  it.each(Array.filter(kinds, Card.hasTargets))(
    "%s keeps to the rules that end it, whatever it is aimed at",
    (kind) => {
      const tables = Array.flatMap(Array.take(looksOf(kind), 1), (look) =>
        Array.flatMap(targets, (target) =>
          Array.map(fewCompanies, (company) => [look, target, ...company])
        )
      );

      const { far, near } = checkTables(tables, [0]);

      assert.isAtMost(
        far,
        near,
        "What a move scores grows with the price or with the points"
      );
    },
    120_000
  );
});
