# API

Recibe las partidas en `POST /api/games` y las guarda en D1. No se pueden leer desde fuera: se consultan con `bun run history`.

Qué es una partida apuntada, cómo se comprueba y cómo se resume está en `packages/history`, que es código puro. Aquí está lo que toca Cloudflare. Qué se guarda y cómo se consulta, en [`PUBLICAR.md`](../../docs/PUBLICAR.md).

| Fichero | Qué hace |
| --- | --- |
| `src/worker.ts` | La API, declarada con Alchemy: su nombre, sus ajustes y lo que hace con cada petición. |
| `src/receive.ts` | Comprueba la petición y pide guardarla. No sabe qué base hay detrás. |
| `src/history.ts`, `src/archive.ts` | Los dos servicios, escribir y leer. Van separados para que el Worker público no pueda leer. |
| `src/d1/` | Lo único que conoce D1: la base (`database.ts`), escribir (`layer.ts`) y leer (`archive.ts`). |
| `migrations/` | Las tablas. |
| `scripts/` | La consulta: exportar (`export.ts`), de la base local o de la publicada (`local.ts`, `published.ts`), y resumir (`stats.ts`). |

La API es un Worker suyo, `girazo-api`, sin dirección propia: desde internet solo se llega a través de la web, que le pasa lo que no es un archivo. Quién la usa lo decide [`alchemy.run.ts`](../../alchemy.run.ts), en la raíz.

## Cambiar de base

Escribe otra carpeta como `src/d1/` y cambia sus importaciones en `src/worker.ts`, `scripts/local.ts` y `scripts/published.ts`. Fuera de `apps/api` no cambia nada. Tiene que pasar `test/storage-contract.ts`, que recoge lo que debe cumplir cualquiera: gana la revisión mayor, un empate no cambia nada y el día es el de la primera llegada.

Las partidas guardadas no se mudan solas.

## Apagar o quitar el historial

Para que el juego deje de enviar, quita `VITE_RECORD_GAMES` en `apps/web/cloudflare/website.ts` y publica. Quien tenga la web abierta sigue intentándolo hasta que recargue.

Para quitarlo del todo, borra `apps/api`, `packages/history` y `apps/web/src/observer.ts`, y lo que los nombra: `alchemy.run.ts`, `apps/web/cloudflare`, `apps/web/src/main.ts`, los `package.json`, `oxlint.config.ts` y `scripts/fence-smoke.ts`. El compilador, el lint y la valla dicen qué falta.

La base `girazo-history` se queda en Cloudflare con sus partidas: Alchemy la olvida, pero no la borra (`RemovalPolicy.retain()`).
