# Publicar Girazo

Solo se sube `main` a GitHub y solo cuando Miguel lo pide. Cada subida a `main` se publica también en la web con su sesión. Nadie busca ni usa credenciales que encuentre en el equipo.

El GIF y el vídeo del README se regraban únicamente cuando Miguel lo pide.

El mismo `StaticSite("Web")` sigue publicando los archivos de `dist` con sus `_headers`. El módulo de historial añade código al Worker `girazo`. Cloudflare [busca primero el archivo](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/). No activar `runWorkerFirst`. Las visitas a la web y a sus archivos siguen sin gastar peticiones de Worker. Las rutas sin archivo sí lo invocan, incluso las que devuelven 404. Solo se acepta `POST /api/games`. No hay lectura pública.

## Entrar en Cloudflare

Alchemy da un enlace que se abre en cualquier dispositivo; no vuelve a `localhost`. En una terminal de este equipo:

```sh
cd apps/infra
DO_NOT_TRACK=1 bun run alchemy profile edit --add Cloudflare
```

1. `OAuth`.
2. `Custom Scopes`. **No** `All Scopes`, que viene marcado y da acceso a toda la cuenta.
3. `ctrl+a` los quita todos. Escribe `memberships.read` y pulsa espacio. Borra el filtro, escribe `workers-scripts.write` y pulsa espacio. Añade `d1.write` para crear la base y aplicar migraciones. Tiene que poner `3 selected`. Intro.
4. Abre el enlace, comprueba que el código es el mismo y acepta. Caduca a los 5 minutos.

`workers-scripts.write` vale para todos los Workers de la cuenta, no solo para este: Cloudflare no deja afinar más. El permiso de D1 también abarca la cuenta. Si ya hay sesión sin este permiso, usa `--reconfigure Cloudflare` en lugar de `--add Cloudflare`. La sesión queda en `~/.alchemy/profiles/`, sin cifrar.

Un agente que lance esto necesita `ALCHEMY_TUI=1` y una terminal de verdad (pty).

## Publicar

Desde el repositorio principal en el equipo que conserva el estado de producción, en `apps/infra`. Antes de desplegar, mirar el plan.

- Se espera actualizar `Web` y su build, sin sustituir el Worker ni cambiar `girazo`, su dirección, la cuenta o las cabeceras. En la primera instalación se crea una sola D1 `History` llamada `girazo-history`, con su migración y el enlace `HISTORY`. El código de la versión instalada de Alchemy no considera que añadir `main` exija sustituir el Worker. Falta confirmarlo con el estado real.
- Parar si aparece una eliminación, una sustitución, una segunda web, un cambio de nombre o una nueva base cuando ya existe una. No aplicar el plan si falta el estado. Comprobar el acceso D1 y que el build usa `GIRAZO_OBSERVER`. Tras publicar comprobar los headers de la portada y un recurso, el 204 del POST y la exportación.
- Mantener desactivados Workers Logs, las trazas y Logpush. No añadir Tail Workers ni exportaciones de peticiones. El código no lee IP, cabeceras de identificación, país o idioma, ni escribe logs de petición. Revisar también los ajustes de la cuenta. El tráfico pasa por Cloudflare y el código no controla sus registros internos.

```sh
bun run plan     # enseña qué va a cambiar
bun run deploy
```

Publicada en https://girazo.cotel.workers.dev. Esa dirección está escrita en `maybeSiteUrl`; si cambia, se cambia ahí y se publica otra vez, para que salga la imagen al compartir.

Sin una persona delante, `deploy` se para a pedir confirmación: `bun run deploy --yes`, después de mirar `plan`.

Publica siempre desde la carpeta principal del repositorio, no desde un worktree: el estado se guarda en `apps/infra/.alchemy/`, fuera de git, y se va con la carpeta.

**Si se pierde el estado**, recuperar una copia antes de operar sobre D1. No confiar en que vuelva a vincular la base. En cuanto al sitio, la web sigue en pie. Al publicar de nuevo, Alchemy debería encontrarla por su nombre fijo (`girazo`) y sus etiquetas, y seguir con ella. Leído en su código, sin probar.

## Retirar

La base tiene `RemovalPolicy.retain()`. Al quitar el módulo o destruir la web, Alchemy olvida el recurso y deja la base en Cloudflare. Antes de volver a instalarlo hay que verificar la adopción de esa misma base en el plan.

```sh
bun run destroy                                                # quita la web
DO_NOT_TRACK=1 bun run alchemy profile edit --remove Cloudflare  # cierra la sesión y anula el permiso
```

A mano: en el panel de Cloudflare, Workers & Pages, `girazo`, Settings, Delete.

## Poner un dominio

En `alchemy.run.ts`, dentro de `StaticSite`:

```ts
domain: { name: "ejemplo.com", redirects: ["www.ejemplo.com"] },
workersDev: false, // o déjalo, si la dirección gratuita debe seguir abierta
```

y `maybeSiteUrl` pasa a `Option.some("https://ejemplo.com")`.

- **Comprado en Cloudflare:** nada más. Cloudflare crea el DNS y el certificado.
- **Comprado fuera:** primero se añade el dominio a la cuenta de Cloudflare (plan gratis) y se cambian los servidores de nombres donde se compró. Cuando salga como activo, igual que arriba. Si ya había un registro CNAME con ese nombre, se borra antes.
- Hay que repetir el inicio de sesión (`--reconfigure Cloudflare`) con más permisos: `zone.read` y `workers-routes.write`, y `dynamic-redirect.write` para la redirección de `www`. Sin probar.
- La partida guardada vive en el navegador y por dirección: al cambiar de dirección, quien tenga una a medias la pierde.

## Si Alchemy falla

Wrangler puede publicar encima del mismo nombre y desincronizar el estado de Alchemy. La configuración estática anterior quitaría el manejador y el enlace con D1. No usarla como sustituto de la publicación completa. Para recuperar solo la web estática, preparar en `apps/web` un `wrangler.jsonc` como este, sin usar el de las pruebas locales.

```jsonc
{
  "name": "girazo",
  "compatibility_date": "2026-11-24",
  "workers_dev": true,
  "preview_urls": false,
  "assets": { "directory": "./dist" },
}
```

```sh
bunx wrangler@4.176.0 login --device --scopes account:read user:read workers_scripts:write
SITE_URL=https://girazo.cotel.workers.dev bun run build && bunx wrangler@4.176.0 deploy
bunx wrangler@4.176.0 logout
```

Después, verificar la adopción con `--adopt` antes de volver a Alchemy.

## Historial en local

Desde la raíz, con Node 24 y Bun. Solo el build que pide el observador lleva envíos. No lo incluyen el desarrollo normal, las pruebas del juego ni el HTML único. El fichero de Wrangler tiene un ID ficticio para desarrollo. Nunca se usa para desplegar.

```sh
GIRAZO_OBSERVER=../infra/history/browser.ts bun run build
cd apps/infra/history
WRANGLER_SEND_METRICS=false bunx wrangler@4.176.0 d1 migrations apply HISTORY --local
WRANGLER_SEND_METRICS=false bunx wrangler@4.176.0 dev --local
```

Para desconectarlo, en `alchemy.run.ts` cambia únicamente la importación de `./history/install.ts` a `./static.ts`. Así se omiten D1, el manejador y el observador. Se puede retirar la carpeta `history` y ejecutar `bun run check` y `bun run build`. En ese caso las órdenes de consulta también dejan de estar disponibles.

## Qué se guarda

Abrir `/#mark=1` una vez en cada navegador para marcar las partidas nuevas y `/#mark=0` para quitar la marca. Funciona con la página ya abierta. El navegador quita la marca de la dirección al leerla y conserva la de la partida en curso. El fragmento no viaja al servidor. Es una etiqueta local que cualquiera puede poner. Cada partida usa un UUID aleatorio. Al recargar se conserva. D1 solo acepta revisiones mayores por UUID. Si otra pestaña ha avanzado la misma partida, la que iba detrás continúa con otro UUID, aunque la primera ya haya empezado otra. Al recargar se abre otra copia si el guardado y el historial discrepan. Las copias comparten semilla y se cuentan por separado en las estadísticas. La cola vuelve a leer los pendientes antes de escribir y al confirmar cada envío. Esto protege las escrituras sucesivas. Dos cambios simultáneos de localStorage no son atómicos y pueden competir. Con igual UUID y revisión gana la primera escritura en D1.

`day` es el día UTC del primer envío recibido por D1. No cambia con las revisiones y puede ser posterior al día en que se jugó si no había red.

La edición 2 trae la tienda. Cada ronda que llega a ella añade `shop`: `discarded`, las tandas que se pagó por cambiar, en orden, y `spent`, lo gastado. `offer` es la última tanda enseñada, `added` la carta que se llevó, `removed` la que pagó por quitar y `surplus` el dinero con el que entró. Las rondas de las partidas de antes no llevan `shop` y conservan la forma de la edición 1. Una partida empezada con la edición 1 la mantiene hasta el final.

La edición 3 trae Campana, Farol, Yoyó e Iglú. Hay cuatro cartas más en las ofertas y se puede salir de la tienda sin carta: esa ronda lleva `skipped` en vez de `added`. Las partidas de la edición 2 siguen con sus 26.

La edición 4 cambia el precio de quitar una carta: 8, 16, 24... en toda la partida, en vez de 20. El guardado lo dice con `removalPricing`, y `spent` suma lo que costó de verdad en cada tienda. Las partidas de la edición 3 no llevan esa marca y siguen pagando 20.

Se envía el guardado con su edición y los resultados observados desde la primera jugada, al acabar turno, elegir, deshacer, rendirse y salir de la página. El navegador conserva la última revisión de hasta 12 partidas. Si falla la red o se agota el cupo, se espera al siguiente ciclo de dos minutos. Tras tres fallos consecutivos solo se vuelve a intentar al recargar o recuperar la conexión. Sin almacenamiento local solo hay cola en memoria. Si se cierra sin conexión y no se vuelve, pueden faltar las últimas jugadas.

El Worker comprueba esquema y tamaño (48 KiB), sin límite por IP. No autentica a quien juega. Una partida inventada pero legal puede pasar y se puede agotar el cupo de escritura. Para validar al consultar se usa `@girazo/rules`. En cuatro partidas legales de ocho rondas (157, 180, 197 y 214 jugadas), decodificar el guardado, generar la suerte y repetirlo con Node 24 en un Mac tardó entre 0,66 y 1,64 ms de mediana en 101 repeticiones por partida. La primera llegó a 11,2 ms, sin contar la comparación de resultados. Son tiempos locales de reloj. No garantizan margen frente a los [10 ms de CPU de Workers Free](https://developers.cloudflare.com/workers/platform/limits/).

## Consultar desde la raíz

```sh
bun run history > girazo-history-local.jsonl
bun run history --remote > girazo-history.jsonl
bun run history:stats girazo-history.jsonl
bun run history:stats girazo-history.jsonl marked
bun run history:stats girazo-history.jsonl unmarked
bun run history:stats girazo-history.jsonl all 1
```

La última saca las estadísticas de la primera edición, la de antes de la tienda. El último número es la edición: 4 si no se pone. Todas salen del mismo archivo, así que para comparar basta con lanzarla una vez con cada una:

```sh
bun run history:stats girazo-history.jsonl all 1 > antes-de-la-tienda.json
bun run history:stats girazo-history.jsonl all 2 > con-tienda.json
bun run history:stats girazo-history.jsonl all 3 > con-pasivas.json
bun run history:stats girazo-history.jsonl all 4 > quitar-cada-vez-mas-caro.json
```

Una partida cuenta en la edición de las reglas con las que se jugó, aunque se terminara después de publicar la siguiente.

`bun run history --remote` necesita permiso para leer D1. No usa la sesión de Alchemy. La vía normal es un token de API de Cloudflare con un solo permiso, «D1 Read», limitado a esta cuenta. Lo crea Miguel y lo guarda como `CLOUDFLARE_API_TOKEN=…` en `~/.config/girazo/cloudflare.env`, legible solo por su usuario. No se enseña ni se copia. El id de la cuenta sale del estado de Alchemy, que solo está en la carpeta desde la que se publica. Desde la raíz de esa carpeta:

```sh
(
  set -a
  . ~/.config/girazo/cloudflare.env
  CLOUDFLARE_ACCOUNT_ID=$(jq -er .attr.accountId apps/infra/.alchemy/state/Girazo/prod/History.json) &&
    bun run history --remote > girazo-history.jsonl
)
```

Los paréntesis evitan que el token se quede en la terminal. Para retirarlo, se anula en el panel de Cloudflare y se borra el fichero.

Sin token, Miguel puede abrir una sesión de Wrangler y cerrarla al acabar:

```sh
WRANGLER_SEND_METRICS=false bunx wrangler@4.176.0 login --device --no-browser --scopes account:read d1:write
bun run history --remote > girazo-history.jsonl
bunx wrangler@4.176.0 logout
```

Enseña una dirección y un código para aprobar desde cualquier navegador. Si ofrece instalar skills de Cloudflare, responder que no. Wrangler no tiene un permiso de solo lectura para D1: `d1:write` también deja cambiar y borrar todas las D1 de la cuenta, aunque la exportación solo haga `SELECT`. `account:read` sirve para encontrar la cuenta. Si hay más de una, poner `CLOUDFLARE_ACCOUNT_ID=<id>` delante de `bun run history --remote`. Hasta el `logout`, la sesión queda en `~/.config/.wrangler/config/default.toml`, sin cifrar y solo legible por su usuario, y se renueva sola.

La exportación pagina por fila y escribe una partida por línea. Si falla el comando, descarta el archivo parcial. No publicar los archivos.

La exportación conserva las partidas con su veredicto. Las estadísticas separan cuatro grupos sin solaparlos.

- `verified` cuenta las partidas verificadas con las reglas de la edición pedida. Solo estas alimentan las medias y los recuentos por carta.
- `legacy` cuenta las verificadas con recompensas anteriores a la edición 1 o alguna jugada con reglas antiguas.
- `otherEdition` cuenta las verificadas de las otras ediciones y las `OtherEdition`, que son de una posterior a este código y necesitan el de su versión.
- `invalid` cuenta las `Invalid`. El campo `reason` distingue una jugada o rendición imposible (`IllegalPlay`), un resultado distinto al repetir (`ResultMismatch`) y una fila ilegible (`MalformedSnapshot`). En este último caso solo se exportan día, veredicto y motivo.

La prueba `history/scripts/edition.test.ts` compara la edición y la huella del código ejecutable que importa `@girazo/rules/game`. Si cambian las reglas, incrementa `edition` en `history/contract.ts` y actualiza ambos valores en la prueba. Para una refactorización equivalente basta actualizar la huella. Conserva los esquemas anteriores al cambiar el contrato. Las pestañas antiguas siguen enviando la versión con la que se abrieron. La prueba guarda dos partidas que envió la edición 1 (`history/fixtures/edition-1.json`) y comprueba que se aceptan, se verifican y se pueden seguir. También una partida de la edición 2 y otra de la 3, a mitad de un turno, a mitad de la tienda y terminadas (`history/fixtures/edition-2.json` y `edition-3.json`).

Si un cambio hace que una pestaña antigua no pueda leer los envíos nuevos, cambia también la clave de la cola en `outbox.ts`: si no, la pestaña antigua los borraría al escribir los suyos. La edición 4 usa `girazo:outbox:4` y recoge al abrirse lo que quedara en `girazo:outbox`, `girazo:outbox:2` y `girazo:outbox:3`.

Cada turno guarda los puntos acumulados y el precio antes de reiniciarlo. La vista calcula la ganancia media por turno completo y el excedente medio de rondas terminadas, negativo si faltaron puntos. Cuenta ofertas, elecciones y retiradas por carta. `offeredByBatch` separa las ofertas por tanda: la primera cifra es la que se ve al entrar, la segunda tras cambiar una vez, y así.

`shop` resume las tiendas, en total y por ronda. `visits` son las tiendas abiertas y `visitsByChanges` cuántas acabaron sin cambiar las tres, con un cambio, con dos... `removals` son las cartas quitadas pagando y `skips` las tiendas de las que se salió sin carta. `meanMoney`, `meanSpent` y `meanUnspent` son las medias del dinero al entrar, lo gastado y lo perdido. Es `null` en la edición 1, que no tenía tienda. Distingue derrotas, victorias, rendiciones y partidas a medias. Una partida a medias aún puede continuar.
