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

/** Which texts are written, whatever they say. Functions are left out. */
const outline = ({ cards, ...rest }: Catalog) => {
  const { captions, gains, ...others } = cards;

  const texts = JSON.stringify({
    ...rest,
    captions: Record.map(captions, Array.isReadonlyArrayEmpty),
    gains: Array.map(Card.KindSchema.literals, (kind) => kind in gains),
    others,
  });

  return texts.replaceAll(QUOTED, (quoted) =>
    quoted.endsWith(":") || quoted === '""' ? quoted : '"…"'
  );
};

describe("the languages of the game", () => {
  it("say the same things", () => {
    assert.strictEqual(outline(es), outline(en));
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
    assert.strictEqual(en.tallies.spaces(0), "0 spaces");
    assert.strictEqual(es.tallies.spaces(0), "0 huecos");
  });

  it("read a whole choice as a sentence", () => {
    const bill = { amount: 2, total: 3 };

    assert.strictEqual(
      en.cards.choices.Turning(bill).spoken,
      "Tilt this card and tilt 3 other cards without using them. Straighten 2 other cards."
    );
    assert.strictEqual(
      es.cards.choices.Turning({ amount: 1, total: 1 }).spoken,
      "Gira esta carta y gira otra carta sin activarla. Endereza otra carta."
    );
    assert.strictEqual(
      en.cards.choices.Points({ amount: 1, total: 1 }).spoken,
      "Tilt this card and pay 1 point. Straighten another card."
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
    const sprout = Obstructed.FewTurned({ amount: 2, missing: 1, total: 3 });
    const costly = Obstructed.FewTurned({ amount: 1, missing: 2, total: 4 });
    const mouth = Obstructed.FewRemovable({ amount: 1, missing: 1, total: 2 });

    assert.deepStrictEqual(
      Array.map([sprout, costly, mouth], es.obstacles.explain),
      [
        "Congelas 3 y enderezas otras 2. Contando Semilla, te falta 1 girada",
        "Congelas 4 y enderezas otra. Contando Semilla, te faltan 2 giradas",
        "Quitas 2 y enderezas otra. Te falta 1 carta",
      ]
    );
    assert.deepStrictEqual(
      Array.map([sprout, costly, mouth], en.obstacles.explain),
      [
        "You freeze 3 and straighten 2 others. Counting Sprout, you need 1 more tilted card",
        "You freeze 4 and straighten another. Counting Sprout, you need 2 more tilted cards",
        "You remove 2 and straighten another. You need 1 more card",
      ]
    );
  });
});
