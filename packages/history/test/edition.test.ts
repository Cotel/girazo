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
        edition: 2,
        fingerprint:
          "5cdd5128ce06325e0e0d35afde2757b340b4f3ff621f7ec7f45c4bf6ce855edb",
      },
      "Replay code changed. Bump edition in contract.ts if the rules changed, then update the edition and fingerprint here. For equivalent rules, update only the fingerprint."
    );
  });
});
