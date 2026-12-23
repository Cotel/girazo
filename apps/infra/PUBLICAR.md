# Publicar Girazo

Solo se sube `main` a GitHub y solo cuando Miguel lo pide. Cada subida a `main` se publica también en la web con su sesión. Nadie busca ni usa credenciales que encuentre en el equipo.

El GIF y el vídeo del README se regraban únicamente cuando Miguel lo pide.

Se publica una web de ficheros estáticos en Cloudflare, sin código de Worker: las visitas son gratis y sin límite, y una dirección que no existe devuelve un 404 sin ejecutar nada. No activar `runWorkerFirst` ni añadir `main`: entonces sí se cuentan.

## Entrar en Cloudflare

Alchemy da un enlace que se abre en cualquier dispositivo; no vuelve a `localhost`. En una terminal de este equipo:

```sh
cd apps/infra
DO_NOT_TRACK=1 bun run alchemy profile edit --add Cloudflare
```

1. `OAuth`.
2. `Custom Scopes`. **No** `All Scopes`, que viene marcado y da acceso a toda la cuenta.
3. `ctrl+a` los quita todos. Escribe `memberships.read` y pulsa espacio. Borra el filtro, escribe `workers-scripts.write` y pulsa espacio. Tiene que poner `2 selected`. Intro.
4. Abre el enlace, comprueba que el código es el mismo y acepta. Caduca a los 5 minutos.

`workers-scripts.write` vale para todos los Workers de la cuenta, no solo para este: Cloudflare no deja afinar más. La sesión queda en `~/.alchemy/profiles/`, sin cifrar.

Un agente que lance esto necesita `ALCHEMY_TUI=1` y una terminal de verdad (pty).

## Publicar

```sh
bun run plan     # enseña qué va a cambiar
bun run deploy
```

Publicada en https://girazo.cotel.workers.dev. Esa dirección está escrita en `maybeSiteUrl`; si cambia, se cambia ahí y se publica otra vez, para que salga la imagen al compartir.

Sin una persona delante, `deploy` se para a pedir confirmación: `bun run deploy --yes`, después de mirar `plan`.

Publica siempre desde la carpeta principal del repositorio, no desde un worktree: el estado se guarda en `apps/infra/.alchemy/`, fuera de git, y se va con la carpeta.

**Si se pierde el estado**, la web sigue en pie. Al publicar de nuevo, Alchemy debería encontrarla por su nombre fijo (`girazo`) y sus etiquetas, y seguir con ella. Leído en su código, sin probar.

## Retirar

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

## Si Alchemy falla: Wrangler

Alchemy es una beta. Wrangler es la herramienta oficial y no guarda estado. `wrangler.jsonc` en `apps/web`:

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
SITE_URL=https://... bun run build && bunx wrangler@4.176.0 deploy
bunx wrangler@4.176.0 delete   # retirar
bunx wrangler@4.176.0 logout
```

Con el mismo nombre, publica encima de la misma web. A partir de ahí no se vuelve a usar Alchemy sin `--adopt`.
