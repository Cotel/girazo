import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { vi } from "vitest";

import * as CardCatalog from "./card-catalog.ts";

// The game picks its language as it loads, and imports load after this.
vi.hoisted(() => {
  vi.stubGlobal("navigator", { languages: ["es"] });
});

const DOCS = "../../../docs";

describe("docs/CARTAS.md, which `bun run cards` brings up to date", () => {
  it("says what the cards of the game say", async () => {
    await expect(CardCatalog.document).toMatchFileSnapshot(`${DOCS}/CARTAS.md`);
  });

  it("shows the drawings of the game", async () => {
    await Promise.all(
      Array.map(CardCatalog.images, ({ drawing, file }) =>
        expect(drawing).toMatchFileSnapshot(`${DOCS}/cartas/${file}`)
      )
    );
  });
});
