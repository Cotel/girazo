# Historial

Guarda las partidas sin nombres y las devuelve para estudiarlas. Es un módulo que se quita sin tocar el juego y que no sabe nada de la web: solo conoce las reglas, porque comprueba y repite las partidas. Sigue la idea de cartucho de [rat-stack](https://ratstack.sh/lore/cartridges).

Qué se guarda y cómo se consulta está en [`PUBLICAR.md`](../../apps/infra/PUBLICAR.md).

## Piezas

| Fichero | Qué hace |
| --- | --- |
| `src/browser.ts`, `src/outbox.ts` | En el navegador: mira la partida, la apunta y la envía. |
| `src/contract.ts` | Lo que viaja entre los dos lados. |
| `src/receive.ts` | Atiende `POST /api/games`. No sabe qué base hay detrás. |
| `src/history.ts`, `src/archive.ts` | Los dos servicios, escribir y leer. Van separados para que el Worker público no pueda leer. |
| `src/d1/` | Lo único que conoce D1: escribir (`layer.ts`), leer (`archive.ts`) y crear la base (`resource.ts`). |
| `src/worker.ts` | El endpoint: junta `receive.ts` con D1. Funciona solo, sin la web. |

## Conectar

El paquete ofrece tres piezas: `database`, `worker` y `browser`. `apps/infra/history.ts` las une a la web, y es el único fichero que nombra este paquete; lo vigila el lint. `apps/infra/alchemy.run.ts` lo importa:

```ts
import * as History from "./history.ts";
```

## Quitar

Cambia esa línea por `./history-off.ts`, que ofrece lo mismo vacío. Al publicar desaparecen el Worker y el envío. Con eso basta para apagarlo.

Para borrar también el código:

1. Borra `packages/history`, `apps/infra/history.ts` y `scripts/removal-smoke.ts`.
2. En `apps/infra/package.json`, quita `@girazo/history` y `@girazo/web`.
3. En el `package.json` de la raíz, quita `history`, `history:stats`, `test:removal` y `packages/history/tsconfig.json`.
4. En `scripts/fence-smoke.ts`, quita `packages/history/src` y las reglas de `apps/infra`. En `oxlint.config.ts`, `historySeam`.
5. `bun install` y `bun run check`.

**Lo que queda:** la base `girazo-history`, con sus partidas. Alchemy la olvida, pero no la borra (`RemovalPolicy.retain()`). Quien tenga la web abierta sigue intentando enviar hasta que recargue.

## Cambiar de base

Escribe otra carpeta como `src/d1/` y cambia su importación en `src/worker.ts` y `scripts/wrangler.ts`, y la ruta de `./database` en `package.json`. En `apps/infra/history.ts` cambia el tipo del enlace `HISTORY`. La base nueva tiene que pasar `test/storage-contract.ts`, que recoge lo que debe cumplir cualquiera: gana la revisión mayor, un empate no cambia nada y el día es el de la primera llegada.

Las partidas guardadas no se mudan solas.

## Comprobar

```sh
bunx vitest run --project @girazo/history
bun run test:removal   # compila la publicación sin este paquete
```
