import { readFileSync } from "node:fs";

import { assert, describe, it } from "@effect/vitest";
import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import { Array, Record } from "effect";

import { catalogs } from "../src/language/catalogs.ts";
import type { Catalog, Offer } from "../src/language/en.ts";

const { en, es } = catalogs;

const { Obstructed } = Activation;

/** A key, with its colon, or a text. */
const QUOTED = /"(?:[^"\\]|\\.)*":?/gu;

const isBare = (caption: Catalog["cards"]["captions"][Card.Kind]) =>
  Array.isReadonlyArrayEmpty(caption);

const whichIn = (texts: Partial<Record<Card.Kind, string>>) =>
  Array.map(Card.KindSchema.literals, (kind) => kind in texts);

/** Which texts are written, whatever they say. Functions are left out. */
const outline = ({ cards, ...rest }: Catalog) => {
  const {
    beforeReturns,
    beforeTopItself,
    captions,
    effects,
    notes,
    withLocks,
    ...others
  } = cards;

  const partsIn = (older: typeof withLocks) =>
    Array.map(Card.KindSchema.literals, (kind) =>
      Array.filter(
        ["caption", "cost", "effect", "note"],
        (part) => part in (older[kind] ?? {})
      )
    );

  const texts = JSON.stringify({
    ...rest,
    beforeReturns: partsIn(beforeReturns),
    beforeTopItself: partsIn(beforeTopItself),
    captions: Record.map(captions, isBare),
    effects: whichIn(effects),
    notes: whichIn(notes),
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

const told = (
  { cards }: Catalog,
  kind: Card.Kind,
  means: Activation.Means,
  offer: Omit<Offer, "name">
) => {
  const name = cards.names[kind];
  const { cost, effect } = cards.choices[means]({ ...offer, name });

  return `${cost} ${effect}`;
};

/** Words Miguel replaced: a card is «enderezada», and a copy is not a clone. */
const OLD_SPANISH = /\b(?:de pie|clon(?:es|ar?|as)?)\b/giu;

describe("the languages of the game", () => {
  it("say enderezada and copia in Spanish", () => {
    const source = readFileSync(
      new URL("../src/language/es.ts", import.meta.url),
      "utf-8"
    );

    assert.deepStrictEqual(source.match(OLD_SPANISH), null);
  });

  it("make how a card stands agree with its name in Spanish", () => {
    const { state, tallies } = es;

    assert.strictEqual(state.named("Eye", true), "Ojo, enderezado.");
    assert.strictEqual(state.named("Heron", true), "Garza, enderezada.");
    assert.strictEqual(state.named("Trident", false), "Tridente, girado.");
    assert.strictEqual(tallies.stillUpright("Eye"), "sigue enderezado");
    assert.strictEqual(tallies.stillTapped("Wind"), "sigue girado");
    assert.strictEqual(tallies.stillTapped("Cherry"), "sigue girada");
  });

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
      const { captions, choices, effects, notes } = cards;
      const { Locking: _locking, ...others } = choices;

      const written = JSON.stringify([
        captions,
        effects,
        notes,
        help.rules({
          canBring: () => true,
          canSkipCard: true,
          scoresAtEnd: true,
          hasLocks: false,
          removalPricing: "Rising",
        }),
        Array.map(Record.values(others), (say) =>
          say({ amount: 1, name: "", prize: 0, total: 1 })
        ),
      ]);

      assert.notMatch(written, /\block|candado/iu);
      assert.match(
        Array.join(
          help.rules({
            canBring: () => true,
            canSkipCard: true,
            scoresAtEnd: false,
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
    assert.strictEqual(es.tallies.upright(1), "1 enderezada");
    assert.strictEqual(es.tallies.stoodUp(2), "2 recién enderezadas");
    assert.strictEqual(en.tallies.thawed(3), "3 thawed");
  });

  it("tell a whole choice in one sentence", () => {
    const first = { amount: 1, prize: 0, total: 1 };
    const second = { amount: 2, prize: 0, total: 3 };

    assert.strictEqual(
      told(en, "GreenArrows", "Freezing", first),
      "Tap Sprout and freeze 1 card: untap another card."
    );
    assert.strictEqual(
      told(en, "GreenArrows", "Freezing", second),
      "Tap Sprout and freeze 3 cards: untap 2 other cards."
    );
    assert.strictEqual(
      told(es, "RedArrows", "Points", first),
      "Gira Llama y paga 1 punto: endereza otra carta."
    );
    assert.strictEqual(
      told(es, "RedArrows", "Points", second),
      "Gira Llama y paga 3 puntos: endereza otras 2 cartas."
    );
    assert.strictEqual(
      told(es, "Key", "Points", { ...first, prize: 5, total: 3 }),
      "Gira Llave y paga 3 puntos: endereza otra carta y suma 5 puntos."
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
        "Descartas 2 y enderezas otra. Contando Boca, te falta 1 carta",
      ]
    );
    assert.deepStrictEqual(
      Array.map([sprout, costly, mouth], en.obstacles.explain),
      [
        "You freeze 3. Counting Sprout, you need 1 more card",
        "You freeze 4. Counting Sprout, you need 2 more cards",
        "You discard 2 and untap another. Counting Mouth, you need 1 more card",
      ]
    );
  });
});
