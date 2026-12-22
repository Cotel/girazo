import { readFileSync } from "node:fs";

import { Array, Schema, String } from "effect";

import type * as Card from "../src/card.ts";

// Repartos y máximos sacados del simulador en Python del que salen las cifras
// de reglas-primera-version.md. Allí cada carta es una letra.
const Letter = Schema.Literals(["M", "F", "N", "B", "P", "A"]);

const kinds: Record<typeof Letter.Type, Card.Kind> = {
  A: "GreenArrows",
  B: "RedArrows",
  F: "Eye",
  M: "Star",
  N: "Flower",
  P: "Arch",
};

const DealsSchema = Schema.fromJsonString(
  Schema.Array(Schema.Tuple([Schema.Int, Schema.String, Schema.Int]))
);

const file = new URL("fixtures/python-optimum.json", import.meta.url);

export const deals = Array.map(
  Schema.decodeSync(DealsSchema)(readFileSync(file, "utf-8")),
  ([seed, letters, best]) => ({
    best,
    order: Array.map(
      Schema.decodeUnknownSync(Schema.Array(Letter))(String.split(letters, "")),
      (letter) => kinds[letter]
    ),
    seed,
  })
);
