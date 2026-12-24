import * as Crypto from "node:crypto";

import { assert, describe, it } from "@effect/vitest";
import * as Esbuild from "esbuild";

import * as Contract from "../src/contract.ts";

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
        edition: 5,
        fingerprint:
          "ee7e48bb551cb3d652abb449fee589d5ff382d554f68989b0c02a0272bc35422",
      },
      "Replay code changed. Bump edition in contract.ts if the rules changed, then update the edition and fingerprint here. For equivalent rules, update only the fingerprint."
    );
  });
});
