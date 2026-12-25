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
        edition: 6,
        fingerprint:
          "8bc7465e34c25477b4ba14682465a2587571b209fb13839154366e22ee53e684",
      },
      "Replay code changed. Bump edition in contract.ts if the rules changed, then update the edition and fingerprint here. For equivalent rules, update only the fingerprint."
    );
  });
});
