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
        edition: 3,
        fingerprint:
          "41f448a8fdf251ba748aaac8b95d5c6d43dadfe7f1c82786645462556b2c1136",
      },
      "Replay code changed. Bump edition in contract.ts if the rules changed, then update the edition and fingerprint here. For equivalent rules, update only the fingerprint."
    );
  });
});
