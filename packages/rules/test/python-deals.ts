import { readFileSync } from "node:fs";

import { Array, Schema, String } from "effect";

import type * as Card from "../src/card.ts";
import type * as Round from "../src/round.ts";

// Deals and best scores from the Python simulator behind the figures in
// reglas-primera-version.md, which writes each card as a letter. Its Spider
// locks and its Lightning freezes itself.
const Letter = Schema.Literals([
  "M",
  "F",
  "N",
  "B",
  "P",
  "A",
  "W",
  "S",
  "L",
  "T",
  "D",
  "E",
  "R",
]);

const kinds: Record<typeof Letter.Type, Card.Kind> = {
  A: "GreenArrows",
  B: "RedArrows",
  D: "Sun",
  E: "Spider",
  L: "Moon",
  F: "Eye",
  M: "Star",
  N: "Flower",
  P: "Arch",
  R: "Lightning",
  S: "Spring",
  T: "Mountain",
  W: "Wind",
};

const DealsSchema = Schema.fromJsonString(
  Schema.Array(Schema.Tuple([Schema.Int, Schema.String, Schema.Int]))
);

export const edition: Round.Edition = "WithLocks";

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
