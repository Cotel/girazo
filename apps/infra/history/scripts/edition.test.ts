import * as Crypto from "node:crypto";

import { assert, describe, it } from "@effect/vitest";
import * as Esbuild from "esbuild";

import * as Contract from "../contract.ts";

describe("history edition", () => {
  it("pins the executable rules reachable from the replay entry point", () => {
    const bundle = Esbuild.buildSync({
      absWorkingDir: import.meta.dirname,
      entryPoints: ["@girazo/rules/game"],
      bundle: true,
      external: ["effect"],
      format: "esm",
      legalComments: "none",
      minifyWhitespace: true,
      treeShaking: false,
      write: false,
    });

    const fingerprint = Crypto.createHash("sha256")
      .update(bundle.outputFiles[0]?.text ?? "")
      .digest("hex");

    assert.deepStrictEqual(
      { edition: Contract.edition, fingerprint },
      {
        edition: 1,
        fingerprint:
          "a1d762b52e60d14ff7cb8ddd8e46a63f3fe182ddd4e95f3702062dc68272b7fb",
      },
      "Replay code changed. Bump edition in contract.ts if the rules changed, then update the edition and fingerprint here. For equivalent rules, update only the fingerprint."
    );
  });
});
