import { recommended as effectRecommended } from "@effect/tsgo/oxlint-presets";
import { Array } from "effect";
import { defineConfig } from "oxlint";
import type { OxlintOverride } from "oxlint";
import core from "ultracite/oxlint/core";
import vitest from "ultracite/oxlint/vitest";

import traitRules from "./oxlint/rules.json" with { type: "json" };

const traitSeverities = Object.fromEntries(
  Array.map(traitRules.rules, ({ rule, severity, ...entry }) => [
    rule,
    "options" in entry ? [severity, ...entry.options] : severity,
  ])
);

const traitExemptions = Array.map(
  traitRules.exempt,
  ({ rule, files }): OxlintOverride => ({ files, rules: { [rule]: "off" } })
);

const scriptOverride: OxlintOverride = {
  files: ["**/*.config.ts", "scripts/**", "apps/api/scripts/**"],
  rules: {
    "effecttsgo/global-console": "off",
    "effecttsgo/node-builtin-import": "off",
  },
};

// The import boundaries judge package names; where a relative import may land
// is `workspace/relative-imports-stay-inside`. A pattern group reads like a
// .gitignore: `*` refuses every package and each `!` lets one back in.
const relativePaths = ["!./**", "!../**"];

// Effect without its HTTP and unstable modules: what code with no I/O uses.
const pureEffect = [
  "!effect",
  "!effect/**",
  "effect/http",
  "effect/http/**",
  "effect/unstable",
  "effect/unstable/**",
];

const boundary = (
  files: string,
  allowed: readonly string[],
  message: string
): OxlintOverride => ({
  files: [files],
  rules: {
    "eslint/no-restricted-imports": [
      "error",
      { patterns: [{ group: ["*", ...allowed, ...relativePaths], message }] },
    ],
  },
});

const rulesBoundary = boundary(
  "packages/rules/src/**",
  pureEffect,
  "The rules package imports only effect (without effect/http and effect/unstable): no screen, browser or Node code. Fix: move what needs this import to apps/web."
);

const historyBoundary = boundary(
  "packages/history/src/**",
  [
    ...pureEffect,
    "!@girazo",
    "@girazo/*",
    "!@girazo/rules",
    "!@girazo/rules/**",
  ],
  "The history package imports only effect (without effect/http and effect/unstable) and @girazo/rules: no browser, Node, Cloudflare or Alchemy code. Fix: move what needs this import to apps/web or apps/api."
);

const webBoundary = boundary(
  "apps/web/src/**",
  [
    "!effect",
    "!effect/**",
    "effect/unstable",
    "effect/unstable/**",
    "!@girazo",
    "@girazo/*",
    "!@girazo/rules",
    "!@girazo/rules/**",
    "!@girazo/history",
    "!@girazo/history/**",
    "!pixi.js",
    "!gsap",
    "!@fontsource",
    "!@fontsource/**",
  ],
  "The web app runs in a browser and imports only effect, @girazo/rules, @girazo/history, pixi.js, gsap and its fonts. Fix: remove the import, or add the package here with a reason."
);

// Browser globals need no import, so the boundaries above cannot catch them.
const pureCode: OxlintOverride = {
  files: ["packages/*/src/**"],
  rules: {
    "workspace/pure-code-shows-its-effects": "error",
    "eslint/no-restricted-globals": [
      "error",
      "window",
      "document",
      "navigator",
      "localStorage",
      "sessionStorage",
      "requestAnimationFrame",
      "fetch",
      "process",
    ],
  },
};

export default defineConfig({
  extends: [core, vitest, effectRecommended],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    ".agents/**",
    ".claude/**",
    "cartas/**",
    "icono/**",
    "moodboards/**",
    "oxlint/**",
    "tools/oxlint/anti-slop/**",
    // A music score, kept exactly as it was delivered.
    "apps/web/src/sound/marea.js",
  ],
  jsPlugins: [
    { name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
    {
      name: "anti-slop-effect",
      specifier: "./tools/oxlint/anti-slop/effect/index.ts",
    },
    { name: "effect", specifier: "./oxlint/effect.ts" },
    { name: "workspace", specifier: "./tools/oxlint/workspace/index.ts" },
  ],
  options: {
    typeAware: true,
  },
  overrides: [
    ...traitExemptions,
    scriptOverride,
    rulesBoundary,
    historyBoundary,
    pureCode,
    webBoundary,
  ],
  rules: {
    ...traitSeverities,
    "anti-slop-effect/no-manual-effect-error-tag": "error",
    "anti-slop-effect/no-manual-tag-comparison": "error",
    "anti-slop-effect/no-manual-tagged-construction": "error",
    "anti-slop-effect/no-service-constructor-imports": "error",
    "anti-slop-effect/prefer-effect-match": "error",
    "anti-slop/no-array-filter-map": "error",
    "anti-slop/no-chained-type-assertions": "error",
    "anti-slop/no-conditional-empty-object-spread": "error",
    "anti-slop/no-known-value-widening": "error",
    "anti-slop/no-module-mocking": "error",
    "anti-slop/no-object-parameters": "error",
    "anti-slop/no-reduce-accumulator-copy": "error",
    "anti-slop/no-reflect-apply": "error",
    "anti-slop/no-reflect-get": "error",
    "anti-slop/no-runtime-typeof": "error",
    "anti-slop/no-shape-in-symbol-names": "error",
    "anti-slop/no-unknown-parameters": "error",
    "anti-slop/no-unknown-returns": "error",
    "anti-slop/no-unknown-type-aliases": "error",
    "anti-slop/no-unsafe-dictionary-type": "error",
    "anti-slop/no-widen-then-assert": "error",
    "anti-slop/require-readable-spacing": "error",
    "anti-slop/require-safety-comment-for-type-assertion": "error",
    "oxc/no-accumulating-spread": "error",
    "typescript/promise-function-async": "off",
    "unicorn/no-array-method-this-argument": "off",
    "workspace/relative-imports-stay-inside": "error",
  },
});
