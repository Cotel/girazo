import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import { Array, Effect } from "effect";

import * as Help from "../src/help.ts";
import { catalogs } from "../src/language/catalogs.ts";
import type { Catalog } from "../src/language/en.ts";

const { en, es } = catalogs;

const fateWith = (rewardCount: Game.Game["rewardCount"]) =>
  Game.castFate(
    rewardCount === undefined
      ? { moves: [], seed: 7 }
      : { moves: [], rewardCount, seed: 7 }
  );

/** The cards that help names, written as the game writes them. */
const namedIn = (words: Catalog, rules: readonly string[]) => {
  const written = Array.join(rules, " ");

  return Array.filter(Card.KindSchema.literals, (kind) =>
    new RegExp(`(?<!\\p{L})${words.cards.names[kind]}(?!\\p{L})`, "u").test(
      written
    )
  );
};

describe("help", () => {
  it.effect.each([undefined, 15, 23, 26, 30] as const)(
    "with %s rewards only names cards that can come up",
    (rewardCount) =>
      Effect.gen(function* namesOwnCards() {
        const fate = yield* fateWith(rewardCount);

        const possible = [
          ...fate.starterDeck,
          ...Array.flatten(fate.rewardShuffles),
        ];

        for (const words of [en, es]) {
          const { rules } = Help.of(words, fate);
          const named = namedIn(words, rules);

          assert.isNotEmpty(named);
          assert.deepStrictEqual(Array.difference(named, possible), []);
        }
      })
  );

  it.effect("names all of them today, and explains no lock", () =>
    Effect.gen(function* today() {
      const fate = yield* Game.castFate(Game.start(7));
      const inEnglish = Help.of(en, fate);
      const inSpanish = Help.of(es, fate);

      assert.include(
        inEnglish.rules,
        "Some cards score on their own: Eye, Heron, Wind, Trident and Cherry at the end of the turn, and Spring and Top whenever you untap them, even for free. Bell, Lantern and Igloo score when something happens to another card. Cherry doubles the whole of the next move that scores: of these points, only those of Spring and Top. What Bell, Lantern and Igloo score doesn’t use up the ×2."
      );
      assert.include(
        inSpanish.rules,
        "Algunas cartas suman aparte: Ojo, Garza, Viento, Tridente y Cereza al final del turno, y Muelle y Peonza cada vez que se enderezan, también gratis. Campana, Farol e Iglú suman cuando le pasa algo a otra carta. Cereza dobla entera la próxima jugada que sume puntos: de estos, solo los de Muelle y Peonza. Lo que suman Campana, Farol e Iglú no gasta el ×2."
      );
      assert.include(
        inSpanish.rules,
        "Las cartas efímeras se descartan al final del turno, después de sumar: las copias de Mariposa, la Estrella de Chispa y las que roba Pompa. Mientras están, ocupan sitio."
      );
      assert.include(
        inSpanish.rules,
        "Primero pagas, después se mueven las cartas y al final sumas. Lo que ganas en una jugada no sirve para pagarla."
      );
      assert.strictEqual(inEnglish.rules.length, inSpanish.rules.length);
      assert.notInclude(inEnglish.signs, "Lock");
    })
  );

  it.effect("keeps how the games dealt before score", () =>
    Effect.gen(function* olderScoring() {
      const fate = yield* fateWith(30);
      const { rules } = Help.of(es, fate);

      assert.match(
        Array.join(rules, " "),
        /Iglú suman cuando le pasa algo a otra carta\. Cereza no duplica estos puntos\./u
      );
      assert.notMatch(Array.join(rules, " "), /al final sumas/u);
    })
  );

  it.effect("offers to go on without a card only where it can be done", () =>
    Effect.gen(function* leavesShop() {
      const today = yield* fateWith(30);
      const published = yield* fateWith(26);

      const ofShop = (fate: typeof today) =>
        Array.filter(Help.of(es, fate).rules, (rule) =>
          rule.startsWith("Entre rondas hay una tienda.")
        );

      assert.match(ofShop(today)[0] ?? "", /o seguir sin ninguna/u);
      assert.match(ofShop(published)[0] ?? "", /Te llevas gratis una/u);
    })
  );

  it.effect("says what removing costs in the game being played", () =>
    Effect.gen(function* priceOfRemoving() {
      const today = yield* Game.castFate(Game.start(7));
      const fixed = yield* fateWith(30);

      const ofShop = (words: Catalog, fate: typeof today) =>
        Array.join(
          Array.filter(Help.of(words, fate).rules, (rule) =>
            /tienda\.|a shop\./u.test(rule)
          ),
          " "
        );

      assert.match(ofShop(es, today), /cuesta 8, y 8 más por cada una que/u);
      assert.match(ofShop(en, today), /costs 8, and 8 more for each one/u);

      for (const words of [es, en]) {
        assert.match(ofShop(words, fixed), /(?:cuesta|costs) 20, /u);
        assert.notMatch(ofShop(words, today), /20/u);
      }
    })
  );

  it.effect("reads well with the few cards of the oldest games", () =>
    Effect.gen(function* oldest() {
      const fate = yield* fateWith(15);
      const { rules, signs } = Help.of(es, fate);

      assert.include(
        rules,
        "Algunas cartas suman aparte: Ojo, Viento y Cereza al final del turno, y Muelle cada vez que se endereza, también gratis. Cereza no duplica estos puntos."
      );
      assert.include(signs, "Lock");
    })
  );
});
