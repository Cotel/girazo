import type * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import { Array, Option } from "effect";

import * as CardText from "../art/card-text.ts";
import * as CardWords from "../language/card-words.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Words from "../words.ts";

const { words } = Catalogs;

const { state } = words;

const usesOf = (kind: Card.Kind, terms: Activation.Terms) => {
  const clauses = CardText.clauses(kind, terms);

  const sentences = Array.map(clauses, ({ cost, effect, maybeObstacle }) =>
    Option.match(maybeObstacle, {
      onNone: () => `${cost} ${effect}`,
      onSome: (obstacle) =>
        `${cost} ${effect} ${state.unavailable(Words.obstacle(words, kind, obstacle))}`,
    })
  );

  return CardText.areAlternatives(clauses)
    ? Array.intersperse(sentences, words.cards.orElse)
    : sentences;
};

/** The rules of a card, in sentences for a screen reader. */
export const rulesOf = (
  kind: Card.Kind,
  terms: Activation.Terms
): readonly string[] =>
  Array.filter(
    [...usesOf(kind, terms), CardWords.of(words, kind, terms).note],
    (sentence) => sentence !== ""
  );
