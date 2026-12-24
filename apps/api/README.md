# API

Recibe las partidas en `POST /api/games` y las guarda en D1. No se pueden leer desde fuera: se consultan con `bun run history`.

Qué es una partida apuntada, cómo se comprueba y cómo se resume está en `packages/history`, que es código puro. Aquí está lo que toca Cloudflare. Qué se guarda y cómo se consulta, en [`PUBLICAR.md`](../../docs/PUBLICAR.md).

| Fichero | Qué hace |
| --- | --- |
| `src/worker.ts` | La entrada: une el endpoint con D1. |
| `src/receive.ts` | Comprueba la petición y pide guardarla. No sabe qué base hay detrás. |
| `src/history.ts`, `src/archive.ts` | Los dos servicios, escribir y leer. Van separados para que el Worker público no pueda leer. |
| `src/d1/` | Lo único que conoce D1: escribir (`layer.ts`) y leer (`archive.ts`). |
| `migrations/` | Las tablas. |
| `scripts/` | La consulta: exportar (`export.ts`) y resumir (`stats.ts`). |
| `wrangler.jsonc` | Escrito a mano, solo para probar en local y consultar esa base. No publica nada: de eso se encarga Alchemy. |

La base y el Worker los crea [`alchemy.run.ts`](../../alchemy.run.ts), en la raíz. Este código solo los usa: Cloudflare llama a `fetch` en `worker.ts` y le pasa la base ya creada en `env.HISTORY`. Por eso de Cloudflare solo se importan tipos.

## Cambiar de base

Escribe otra carpeta como `src/d1/` y cambia su importación en `src/worker.ts` y `scripts/wrangler.ts`. En `alchemy.run.ts`, crea la base nueva y cambia el tipo del enlace `HISTORY`. Tiene que pasar `test/storage-contract.ts`, que recoge lo que debe cumplir cualquiera: gana la revisión mayor, un empate no cambia nada y el día es el de la primera llegada.

Las partidas guardadas no se mudan solas.

## Apagar o quitar el historial

Para que el juego deje de enviar, quita `GIRAZO_RECORD_GAMES` en `alchemy.run.ts` y publica. Quien tenga la web abierta sigue intentándolo hasta que recargue.

Para quitarlo del todo, borra `apps/api`, `packages/history` y `apps/web/src/observer.ts`, y lo que los nombra: `alchemy.run.ts`, `apps/web/src/main.ts`, `apps/web/vite.config.ts`, los `package.json`, `oxlint.config.ts` y `scripts/fence-smoke.ts`. El compilador, el lint y la valla dicen qué falta.

La base `girazo-history` se queda en Cloudflare con sus partidas: Alchemy la olvida, pero no la borra (`RemovalPolicy.retain()`).
