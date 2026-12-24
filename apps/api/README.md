# API

El Worker de Girazo. Recibe las partidas en `POST /api/games` y las guarda en D1. No se pueden leer desde fuera: se consultan con `bun run history`.

Qué es una partida apuntada, cómo se comprueba y cómo se resume está en `packages/history`, que es código puro. Aquí está lo que toca Cloudflare. Qué se guarda y cómo se consulta, en [`PUBLICAR.md`](../../docs/PUBLICAR.md).

| Fichero | Qué hace |
| --- | --- |
| `src/worker.ts` | El Worker, declarado con Alchemy: su nombre, sus ajustes y lo que hace con cada petición. |
| `src/files.ts` | El hueco para los archivos de la web, que van en el mismo Worker. |
| `src/receive.ts` | Comprueba la petición y pide guardarla. No sabe qué base hay detrás. |
| `src/history.ts`, `src/archive.ts` | Los dos servicios, escribir y leer. Van separados para que el Worker público no pueda leer. |
| `src/d1/` | Lo único que conoce D1: la base (`database.ts`), escribir (`layer.ts`) y leer (`archive.ts`). |
| `migrations/` | Las tablas. |
| `scripts/` | La consulta: exportar (`export.ts`), de la base local o de la publicada (`local.ts`, `published.ts`), y resumir (`stats.ts`). |

Se publica un solo Worker, `girazo`, con la API y los archivos de la web. La API no sabe qué web lleva: se la da [`alchemy.run.ts`](../../alchemy.run.ts), en la raíz. Cloudflare sirve los archivos sin pasar por este código, que solo contesta a lo demás.

## Cambiar de base

Escribe otra carpeta como `src/d1/` y cambia sus importaciones en `src/worker.ts`, `scripts/local.ts` y `scripts/published.ts`. Fuera de `apps/api` no cambia nada. Tiene que pasar `test/storage-contract.ts`, que recoge lo que debe cumplir cualquiera: gana la revisión mayor, un empate no cambia nada y el día es el de la primera llegada.

Las partidas guardadas no se mudan solas.

## Apagar o quitar el historial

Para que el juego deje de enviar, quita `VITE_RECORD_GAMES` en `apps/web/site.ts` y publica. Quien tenga la web abierta sigue intentándolo hasta que recargue.

Para quitarlo del todo, deja en `apps/api` solo `src/worker.ts`, sin la base y contestando 404, y `src/files.ts`: el Worker sigue llevando la web. Borra lo demás de `apps/api`, `packages/history` y `apps/web/src/observer.ts`, y lo que los nombra: `apps/web/src/main.ts`, los `package.json`, `oxlint.config.ts` y `scripts/fence-smoke.ts`. El compilador, el lint y la valla dicen qué falta.

La base `girazo-history` se queda en Cloudflare con sus partidas: Alchemy la olvida, pero no la borra (`RemovalPolicy.retain()`).
