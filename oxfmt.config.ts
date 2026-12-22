import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  ignorePatterns: [
    ...(ultracite.ignorePatterns ?? []),
    ".agents/**",
    ".claude/**",
    "cartas/**",
    "icono/**",
    "moodboards/**",
    "favicon.svg",
    "reglas-primera-version.md",
    "oxlint/**",
    "tools/oxlint/anti-slop/**",
    // A music score, kept exactly as it was delivered.
    "apps/web/src/sound/marea.js",
    "bun.lock",
    "skills-lock.json",
  ],
});
