import type * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import { Array, Option } from "effect";

import * as CardText from "../art/card-text.ts";
import * as CardWords from "../language/card-words.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Words from "../words.ts";

const { words } = Catalogs;

const { state } = words;

/** The rules of a card, in sentences for a screen reader. */
export const rulesOf = (
  kind: Card.Kind,
  terms: Activation.Terms
): readonly string[] => {
  const clauses = CardText.clauses(kind, terms);
  const { gain, note } = CardWords.of(words, kind, terms);

  const spoken = Array.map(clauses, ({ maybeObstacle, spoken: rule }) =>
    Option.match(maybeObstacle, {
      onNone: () => rule,
      onSome: (obstacle) =>
        `${rule} ${state.unavailable(Words.obstacle(words, kind, obstacle))}`,
    })
  );

  const gains = Array.isReadonlyArrayEmpty(clauses) ? gain : [];

  return Array.filter(
    [
      ...(Array.isReadonlyArrayEmpty(gains)
        ? []
        : [state.whenTilted, ...gains]),
      Array.join(spoken, ` ${state.orElse} `),
      note,
    ],
    (sentence) => sentence !== ""
  );
};
