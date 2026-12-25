# Publicar Girazo

Solo se sube `main` a GitHub y solo cuando Miguel lo pide. Cada subida a `main` se publica también en la web con su sesión. Nadie busca ni usa credenciales que encuentre en el equipo.

El GIF y el vídeo del README se regraban únicamente cuando Miguel lo pide.

Es un solo Worker, `girazo`, declarado en `apps/api/src/worker.ts`: lleva los archivos de la web, con sus `_headers`, y la API con su base. Cómo se compila la web está en `alchemy.run.ts`. Cloudflare [busca primero el archivo](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/). No activar `runWorkerFirst`. Las visitas a la web y a sus archivos siguen sin gastar peticiones de Worker. Las rutas sin archivo sí lo invocan, incluso las que devuelven 404. Solo se acepta `POST /api/games`. No hay lectura pública.

## Entrar en Cloudflare

Alchemy da un enlace que se abre en cualquier dispositivo; no vuelve a `localhost`. En una terminal de este equipo, desde la raíz:

```sh
DO_NOT_TRACK=1 bun run alchemy profile edit --add Cloudflare
```

1. `OAuth`.
2. `Custom Scopes`. **No** `All Scopes`, que viene marcado y da acceso a toda la cuenta.
3. `ctrl+a` los quita todos. Escribe `memberships.read` y pulsa espacio. Borra el filtro, escribe `workers-scripts.write` y pulsa espacio. Añade `d1.write` para crear la base y aplicar migraciones. Tiene que poner `3 selected`. Intro.
4. Abre el enlace, comprueba que el código es el mismo y acepta. Caduca a los 5 minutos.

`workers-scripts.write` vale para todos los Workers de la cuenta, no solo para este: Cloudflare no deja afinar más. El permiso de D1 también abarca la cuenta. Si ya hay sesión sin este permiso, usa `--reconfigure Cloudflare` en lugar de `--add Cloudflare`. La sesión queda en `~/.alchemy/profiles/`, sin cifrar.

Un agente que lance esto necesita `ALCHEMY_TUI=1` y una terminal de verdad (pty).

## Publicar

Desde la raíz del repositorio principal, en el equipo que conserva el estado de producción. Antes de desplegar, mirar el plan.

- Parar si aparece una eliminación, una sustitución, una segunda web, un cambio de nombre o una nueva base cuando ya existe una. No aplicar el plan si falta el estado. Comprobar el acceso D1 y que la web se compila con `VITE_RECORD_GAMES`. Tras publicar comprobar los headers de la portada y un recurso, el 204 del POST y la exportación.
- Mantener desactivados Workers Logs, las trazas y Logpush. No añadir Tail Workers ni exportaciones de peticiones. El código no lee IP, cabeceras de identificación, país o idioma, ni escribe logs de petición. Revisar también los ajustes de la cuenta. El tráfico pasa por Cloudflare y el código no controla sus registros internos.

```sh
bun run plan     # enseña qué va a cambiar
bun run deploy
```

Publicada en https://girazo.cotel.workers.dev. Esa dirección está escrita en `VITE_SITE_URL`, en `alchemy.run.ts`; si cambia, se cambia ahí y se publica otra vez, para que salga la imagen al compartir.

Sin una persona delante, `deploy` se para a pedir confirmación: `bun run deploy --yes`, después de mirar `plan`.

Publica siempre desde la carpeta principal del repositorio, no desde un worktree: el estado se guarda en `.alchemy/`, en la raíz, fuera de git, y se va con la carpeta.

**Si se pierde el estado**, recuperar una copia antes de operar sobre D1. No confiar en que vuelva a vincular la base. En cuanto al sitio, la web sigue en pie. Al publicar de nuevo, Alchemy debería encontrarla por su nombre fijo (`girazo`) y sus etiquetas, y seguir con ella. Leído en su código, sin probar.

## Retirar

La base tiene `RemovalPolicy.retain()`. Al quitar el módulo o destruir la web, Alchemy olvida el recurso y deja la base en Cloudflare. Antes de volver a instalarlo hay que verificar la adopción de esa misma base en el plan.

```sh
bun run destroy                                                # quita la web
DO_NOT_TRACK=1 bun run alchemy profile edit --remove Cloudflare  # cierra la sesión y anula el permiso
```

A mano: en el panel de Cloudflare, Workers & Pages, `girazo`, Settings, Delete.

## Poner un dominio

En `apps/api/src/worker.ts`, con los ajustes del Worker:

```ts
domain: { name: "ejemplo.com", redirects: ["www.ejemplo.com"] },
workersDev: false, // o déjalo, si la dirección gratuita debe seguir abierta
```

y `VITE_SITE_URL`, ahí mismo, pasa a `"https://ejemplo.com"`.

- **Comprado en Cloudflare:** nada más. Cloudflare crea el DNS y el certificado.
- **Comprado fuera:** primero se añade el dominio a la cuenta de Cloudflare (plan gratis) y se cambian los servidores de nombres donde se compró. Cuando salga como activo, igual que arriba. Si ya había un registro CNAME con ese nombre, se borra antes.
- Hay que repetir el inicio de sesión (`--reconfigure Cloudflare`) con más permisos: `zone.read` y `workers-routes.write`, y `dynamic-redirect.write` para la redirección de `www`. Sin probar.
- La partida guardada vive en el navegador y por dirección: al cambiar de dirección, quien tenga una a medias la pierde.

## Si Alchemy falla

Wrangler puede publicar encima del mismo nombre y desincronizar el estado de Alchemy. Esta receta deja la web sin la API: no sustituye a la publicación completa. Para recuperar solo la web estática, preparar en `apps/web` un `wrangler.jsonc` como este.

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
bun run build && (cd apps/web && bunx wrangler@4.176.0 deploy)
bunx wrangler@4.176.0 logout
```

Esa web no lleva la imagen al compartir ni envía partidas.

Después, verificar la adopción con `--adopt` antes de volver a Alchemy.

## Historial en local

```sh
bun run dev
```

Alchemy arranca Vite con la web en http://localhost:1337 y detrás, en el puerto 1338, el Worker con la API y una base D1 local con sus migraciones. Vite le pasa lo que va a `/api`. Los dos se recargan al cambiar el código. No necesita cuenta ni toca Cloudflare: usa la etapa `local`, aparte de la de producción, y lo guarda en `.alchemy/`. Las partidas que se jueguen ahí se leen con `bun run history`.

Solo envía partidas la web que arranca o compila Alchemy: le da `VITE_RECORD_GAMES`. No la llevan `bun run build` a mano, las pruebas del juego ni el HTML único.

En el 1337 la web va sin compilar y sin las cabeceras de `_headers`. En http://localhost:1338 está la web compilada, con ellas, como se publica.

Cómo apagarlo o quitarlo está en [`apps/api/README.md`](../apps/api/README.md). Si se quita, las órdenes de consulta también dejan de estar disponibles.

## Qué se guarda

Abrir `/#mark=1` una vez en cada navegador para marcar las partidas nuevas y `/#mark=0` para quitar la marca. Funciona con la página ya abierta. El navegador quita la marca de la dirección al leerla y conserva la de la partida en curso. El fragmento no viaja al servidor. Es una etiqueta local que cualquiera puede poner. Cada partida usa un UUID aleatorio. Al recargar se conserva. D1 solo acepta revisiones mayores por UUID. Si otra pestaña ha avanzado la misma partida, la que iba detrás continúa con otro UUID, aunque la primera ya haya empezado otra. Al recargar se abre otra copia si el guardado y el historial discrepan. Las copias comparten semilla y se cuentan por separado en las estadísticas. La cola vuelve a leer los pendientes antes de escribir y al confirmar cada envío. Esto protege las escrituras sucesivas. Dos cambios simultáneos de localStorage no son atómicos y pueden competir. Con igual UUID y revisión gana la primera escritura en D1.

`day` es el día UTC del primer envío recibido por D1. No cambia con las revisiones y puede ser posterior al día en que se jugó si no había red.

La edición 2 trae la tienda. Cada ronda que llega a ella añade `shop`: `discarded`, las tandas que se pagó por cambiar, en orden, y `spent`, lo gastado. `offer` es la última tanda enseñada, `added` la carta que se llevó, `removed` la que pagó por quitar y `surplus` el dinero con el que entró. Las rondas de las partidas de antes no llevan `shop` y conservan la forma de la edición 1. Una partida empezada con la edición 1 la mantiene hasta el final.

La edición 3 trae Campana, Farol, Yoyó e Iglú. Hay cuatro cartas más en las ofertas y se puede salir de la tienda sin carta: esa ronda lleva `skipped` en vez de `added`. Las partidas de la edición 2 siguen con sus 26.

La edición 4 cambia el precio de quitar una carta: 8, 16, 24... en toda la partida, en vez de 20. El guardado lo dice con `removalPricing`, y `spent` suma lo que costó de verdad en cada tienda. Las partidas de la edición 3 no llevan esa marca y siguen pagando 20.

La edición 5 quita Flor del mazo inicial, que pasa a 7 cartas, y cambia Cereza: dobla también lo que una carta suma al enderezarse. Garza suma 5 más si acaba enderezada y acompañada. Los efectos se cobran al final de la jugada, así que sus puntos ya no pagan esa misma jugada y Cereza la dobla entera. El guardado lo dice con `starterCount`. Las partidas de la edición 4 no llevan esa marca y acaban con su mazo de 8, su Cereza, su Garza y cobrando cada carta al momento.

La edición 6 cambia Peonza: al enderezarse también se cuenta a sí misma, con el mismo máximo de 6. El guardado lo dice con `topCounts`. Las partidas de la edición 5 no llevan esa marca y acaban con su Peonza.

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

La última saca las estadísticas de la primera edición, la de antes de la tienda. El último número es la edición: 6 si no se pone. Todas salen del mismo archivo, así que para comparar basta con lanzarla una vez con cada una:

```sh
bun run history:stats girazo-history.jsonl all 1 > antes-de-la-tienda.json
bun run history:stats girazo-history.jsonl all 2 > con-tienda.json
bun run history:stats girazo-history.jsonl all 3 > con-pasivas.json
bun run history:stats girazo-history.jsonl all 4 > quitar-cada-vez-mas-caro.json
bun run history:stats girazo-history.jsonl all 5 > mazo-de-7.json
bun run history:stats girazo-history.jsonl all 6 > peonza-se-cuenta.json
```

Una partida cuenta en la edición de las reglas con las que se jugó, aunque se terminara después de publicar la siguiente.

`bun run history --remote` necesita permiso para leer D1. No usa la sesión de Alchemy, que también puede escribir, sino un token de API de Cloudflare con un solo permiso, «D1 Read», limitado a esta cuenta. Lo crea Miguel y lo guarda como `CLOUDFLARE_API_TOKEN=…` en `~/.config/girazo/cloudflare.env`, legible solo por su usuario. No se enseña ni se copia. La cuenta y la base salen del estado de Alchemy, que solo está en la carpeta desde la que se publica. Desde la raíz de esa carpeta:

```sh
(
  set -a
  . ~/.config/girazo/cloudflare.env
  bun run history --remote > girazo-history.jsonl
)
```

Los paréntesis evitan que el token se quede en la terminal. Para retirarlo, se anula en el panel de Cloudflare y se borra el fichero.

La exportación pagina por fila y escribe una partida por línea. Si falla el comando, descarta el archivo parcial. No publicar los archivos.

La exportación conserva las partidas con su veredicto. Las estadísticas separan cuatro grupos sin solaparlos.

- `verified` cuenta las partidas verificadas con las reglas de la edición pedida. Solo estas alimentan las medias y los recuentos por carta.
- `legacy` cuenta las verificadas con recompensas anteriores a la edición 1, con alguna jugada con reglas antiguas o con una mezcla de marcas que ninguna edición reparte.
- `otherEdition` cuenta las verificadas de las otras ediciones y las `OtherEdition`, que son de una posterior a este código y necesitan el de su versión.
- `invalid` cuenta las `Invalid`. El campo `reason` distingue una jugada o rendición imposible (`IllegalPlay`), un resultado distinto al repetir (`ResultMismatch`) y una fila ilegible (`MalformedSnapshot`). En este último caso solo se exportan día, veredicto y motivo.

La prueba `packages/history/test/edition.test.ts` compara la edición y la huella del código ejecutable que importa `@girazo/rules/game`. Si cambian las reglas, incrementa `edition` en `packages/history/src/contract.ts` y actualiza ambos valores en la prueba. Para una refactorización equivalente basta actualizar la huella. Conserva los esquemas anteriores al cambiar el contrato. Las pestañas antiguas siguen enviando la versión con la que se abrieron. La prueba guarda dos partidas que envió la edición 1 (`packages/history/test/fixtures/edition-1.json`) y comprueba que se aceptan, se verifican y se pueden seguir. También una partida de cada edición de la 2 a la 5, a mitad de un turno, a mitad de la tienda y terminadas (de `edition-2.json` a `edition-5.json`, en la misma carpeta).

Si un cambio hace que una pestaña antigua no pueda leer los envíos nuevos, cambia también la clave de la cola en `outbox.ts`: si no, la pestaña antigua los borraría al escribir los suyos. La edición 6 usa `girazo:outbox:6` y recoge al abrirse lo que quedara en `girazo:outbox` y en las que acaban de `:2` a `:5`.

Cada turno guarda los puntos acumulados y el precio antes de reiniciarlo. La vista calcula la ganancia media por turno completo y el excedente medio de rondas terminadas, negativo si faltaron puntos. Cuenta ofertas, elecciones y retiradas por carta. `offeredByBatch` separa las ofertas por tanda: la primera cifra es la que se ve al entrar, la segunda tras cambiar una vez, y así.

`shop` resume las tiendas, en total y por ronda. `visits` son las tiendas abiertas y `visitsByChanges` cuántas acabaron sin cambiar las tres, con un cambio, con dos... `removals` son las cartas quitadas pagando y `skips` las tiendas de las que se salió sin carta. `meanMoney`, `meanSpent` y `meanUnspent` son las medias del dinero al entrar, lo gastado y lo perdido. Es `null` en la edición 1, que no tenía tienda. Distingue derrotas, victorias, rendiciones y partidas a medias. Una partida a medias aún puede continuar.
