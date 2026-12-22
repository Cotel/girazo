import { assert, describe, it } from "@effect/vitest";

import * as Locale from "../src/language/locale.ts";

describe("the language of the game", () => {
  it("speaks Spanish to any Spanish", () => {
    assert.strictEqual(Locale.choose(["es"]), "es");
    assert.strictEqual(Locale.choose(["es-MX", "en"]), "es");
    assert.strictEqual(Locale.choose(["ES-419"]), "es");
  });

  it("follows the reader's order, skipping what it does not speak", () => {
    assert.strictEqual(Locale.choose(["fr-FR", "es-ES", "en-US"]), "es");
    assert.strictEqual(Locale.choose(["ca", "en-GB", "es"]), "en");
  });

  it("falls back to English", () => {
    assert.strictEqual(Locale.choose(["fr-FR", "de"]), "en");
    assert.strictEqual(Locale.choose([]), "en");
  });

  it("does not take another language for one that starts the same", () => {
    assert.strictEqual(Locale.choose(["est"]), "en");
  });
});
