import { readFileSync } from "node:fs";

import { assert, describe, it } from "@effect/vitest";
import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import { Array, Record } from "effect";

import { catalogs } from "../src/language/catalogs.ts";
import type { Catalog } from "../src/language/en.ts";

const { en, es } = catalogs;

const { Obstructed } = Activation;

/** A key, with its colon, or a text. */
const QUOTED = /"(?:[^"\\]|\\.)*":?/gu;

const isBare = (caption: Catalog["cards"]["captions"][Card.Kind]) =>
  Array.isReadonlyArrayEmpty(caption);

/** Which texts are written, whatever they say. Functions are left out. */
const outline = ({ cards, ...rest }: Catalog) => {
  const { beforeReturns, captions, gains, withLocks, ...others } = cards;

  const partsIn = (older: typeof withLocks) =>
    Array.map(Card.KindSchema.literals, (kind) =>
      Array.filter(
        ["caption", "gain", "note"],
        (part) => part in (older[kind] ?? {})
      )
    );

  const texts = JSON.stringify({
    ...rest,
    beforeReturns: partsIn(beforeReturns),
    captions: Record.map(captions, isBare),
    gains: Array.map(Card.KindSchema.literals, (kind) => kind in gains),
    others,
    withLocks: partsIn(withLocks),
  });

  return texts.replaceAll(QUOTED, (quoted) =>
    quoted.endsWith(":") || quoted === '""' ? quoted : '"…"'
  );
};

/** The names in the code keep the words the texts no longer use. */
const OLD_WORDS =
  /(?<!sign\(")\b(?:tilt(?:ed|s|ing)?|straighten(?:ed|s|ing)?|upright)\b(?!\(|: | =)/giu;

describe("the languages of the game", () => {
  it("say tap and untap in English", () => {
    const source = readFileSync(
      new URL("../src/language/en.ts", import.meta.url),
      "utf-8"
    );

    assert.deepStrictEqual(source.match(OLD_WORDS), null);
  });

  it("say the same things", () => {
    assert.strictEqual(outline(es), outline(en));
  });

  it("only speak of locks to the games that have them", () => {
    for (const { cards, help } of Record.values(catalogs)) {
      const { captions, choices, gains, notes } = cards;
      const { Locking: _locking, ...others } = choices;

      const written = JSON.stringify([
        captions,
        gains,
        notes,
        help.rules({
          canBring: () => true,
          canSkipCard: true,
          doublesReturns: true,
          hasLocks: false,
          removalPricing: "Rising",
        }),
        Array.map(Record.values(others), (say) =>
          say({ amount: 1, prize: 0, total: 1 })
        ),
      ]);

      assert.notMatch(written, /\block|candado/iu);
      assert.match(
        Array.join(
          help.rules({
            canBring: () => true,
            canSkipCard: true,
            doublesReturns: false,
            hasLocks: true,
            removalPricing: "Fixed",
          }),
          " "
        ),
        /\block|candado/iu
      );
    }
  });

  it("give each card a name of its own", () => {
    for (const { cards } of Record.values(catalogs)) {
      const names = Record.values(cards.names);

      assert.strictEqual(new Set(names).size, names.length);
    }
  });

  it("agree with one and with many", () => {
    assert.strictEqual(en.ending.short(1), "You are 1 point short.");
    assert.strictEqual(en.ending.short(2), "You are 2 points short.");
    assert.strictEqual(es.ending.short(1), "Te falta 1 punto.");
    assert.strictEqual(es.ending.short(2), "Te faltan 2 puntos.");
    assert.strictEqual(es.tallies.tilted(1), "1 girada");
    assert.strictEqual(en.tallies.freed(0), "0 freed");
    assert.strictEqual(es.tallies.freed(1), "1 liberada");
    assert.strictEqual(es.tallies.thawed(1), "1 descongelada");
    assert.strictEqual(es.tallies.thawed(3), "3 descongeladas");
    assert.strictEqual(en.tallies.thawed(3), "3 thawed");
  });

  it("read a whole choice as a sentence", () => {
    const bill = { amount: 2, prize: 0, total: 3 };

    assert.strictEqual(
      en.cards.choices.Freezing(bill).spoken,
      "Tap this card and freeze 3 cards. Untap 2 other cards."
    );
    assert.strictEqual(
      es.cards.choices.Freezing({ amount: 1, prize: 0, total: 1 }).spoken,
      "Gira esta carta y congela 1 carta. Endereza otra carta."
    );
    assert.strictEqual(
      en.cards.choices.Points({ amount: 1, prize: 0, total: 1 }).spoken,
      "Tap this card and pay 1 point. Untap another card."
    );
    assert.strictEqual(
      es.cards.choices.Points({ amount: 1, prize: 5, total: 3 }).spoken,
      "Gira esta carta y paga 3 puntos. Endereza otra carta y suma 5 puntos."
    );
  });

  it("explain why an option is not available", () => {
    const one = Obstructed.FewInPile({ found: 1, needed: 2 });
    const none = Obstructed.FewInPile({ found: 0, needed: 2 });

    assert.strictEqual(
      en.obstacles.explain(one),
      "The deck has 1 card. You need 2"
    );
    assert.strictEqual(
      es.obstacles.explain(one),
      "Queda 1 carta en el mazo. Necesitas 2"
    );
    assert.strictEqual(en.obstacles.explain(none), "The deck is empty");
  });

  it("tell where the cards of a blocked effect go", () => {
    const sprout = Obstructed.FewToFreeze({ missing: 1, total: 3 });
    const costly = Obstructed.FewToFreeze({ missing: 2, total: 4 });
    const mouth = Obstructed.FewRemovable({ amount: 1, missing: 1, total: 2 });

    assert.deepStrictEqual(
      Array.map([sprout, costly, mouth], es.obstacles.explain),
      [
        "Congelas 3. Contando Semilla, te falta 1 carta",
        "Congelas 4. Contando Semilla, te faltan 2 cartas",
        "Quitas 2 y enderezas otra. Contando Boca, te falta 1 carta",
      ]
    );
    assert.deepStrictEqual(
      Array.map([sprout, costly, mouth], en.obstacles.explain),
      [
        "You freeze 3. Counting Sprout, you need 1 more card",
        "You freeze 4. Counting Sprout, you need 2 more cards",
        "You remove 2 and untap another. Counting Mouth, you need 1 more card",
      ]
    );
  });
});
