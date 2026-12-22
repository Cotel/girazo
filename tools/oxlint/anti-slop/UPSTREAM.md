# Upstream

Vendored from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) at commit `63dbb09f73438e550a6991dc6d778f979ffbf183` (shallow clone of `main` on 2026-12-20), using that commit's `skills/install-anti-slop/assets/anti-slop` copied by `skills/install-anti-slop/scripts/install.mjs`. MIT licensed; see `LICENSE`.

Entry points:

- `tools/oxlint/anti-slop/index.ts` (plugin `anti-slop`, all generic rules at `error`)
- `tools/oxlint/anti-slop/effect/index.ts` (plugin `anti-slop-effect`, all Effect rules at `error`)

Upstream now recommends [`cloudflare/oxlint-config`](https://github.com/cloudflare/oxlint-config) over anti-slop. This repository keeps anti-slop because it was requested explicitly.

These files are ours now. Take upstream fixes with the `install-anti-slop` skill's update procedure (stage beside this copy and merge, never overwrite).

## Local changes

None.
