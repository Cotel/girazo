# Work by other people

The [MIT license](LICENSE) of Girazo does not cover anything on this page.

## Copied into this repository

- `.agents/traits` and `oxlint/`: by Devin Jameson, from [devinjameson/effect-traits](https://github.com/devinjameson/effect-traits/tree/4ca5a38761e2dd27f37449328e104a812fb6e4cf), commit `4ca5a38761e2dd27f37449328e104a812fb6e4cf`. **The original has no license, and we do not grant one.** To reuse these files, ask their author. Changed here: the Effect UI rules are left out, since Girazo does not use it. That removes their section, the `effect-ui` plugin, `name-ui-messages-as-facts`, `name-derived-model-values-next`, `name-test-harnesses-by-kind`, `reserve-pascal-case-for-components` and `import-folders-through-barrels`, with `rules.json` and `rules.test.ts` trimmed to match.
- `.agents/skills/effect` and its copy in `.claude/skills/effect`: by Kit Langton, from [kitlangton/skills](https://github.com/kitlangton/skills/tree/71195e36024ebd2e66c5beac946e81eafd5abc43), commit `71195e36024ebd2e66c5beac946e81eafd5abc43`. MIT, with its `LICENSE` in each folder.
- `tools/oxlint/anti-slop`: by Dillon Mulroy, from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop/tree/63dbb09f73438e550a6991dc6d778f979ffbf183), commit `63dbb09f73438e550a6991dc6d778f979ffbf183`. MIT, with its `LICENSE` in the folder. Inside, `vendor/eslint-stylistic` is also MIT and has its own `LICENSE`.

## Installed as dependencies

These are not in the repository, but the built game includes them.

- Lettering: Permanent Marker (Apache 2.0) and Rubik (SIL OFL 1.1). The published site carries both licenses in `licencias-letras.txt`.
- Libraries: the published site lists them, with their licenses, in `licencias.md`. The single-file build carries all of these inside, at the end of the HTML. GSAP has [its own license](https://gsap.com/standard-license), which is not MIT.

## Followed as a guide

- `.agents/skills/verify-girazo` is written for Girazo and has its license. Its sections, and those of its feature map, follow [create-verification-skill](https://github.com/cursor/plugins/tree/main/pstack/skills/create-verification-skill) from pstack, by Cursor (MIT). No text or code of theirs is copied.
