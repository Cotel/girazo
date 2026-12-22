# Girazo

Juego de cartas para navegador. Esta versión es una sola ronda de 4 turnos.

- **Reglas:** `reglas-primera-version.md` manda. No se cambia sin permiso de Miguel; ante una duda, la opción más simple, y se cuenta al entregar.
- **Aspecto:** `moodboards/tinta/Fuga.png`, sin rayado en el borde de las cartas. No toques `moodboards/`, `icono/` ni `cartas/` (ahí trabaja otro agente en el dibujo de las cartas). No están en git: añade ficheros por su nombre, nunca `git add -A`.
- **Git:** repositorio solo local. Sin remoto y sin subirlo a ningún sitio.

## Dónde está cada cosa

- `packages/rules`: las reglas, puras. No importan nada de la pantalla ni usan nada del navegador; lo impide el lint (`oxlint.config.ts`).
- `apps/web/src/art`: el dibujo de las cartas (pictogramas, textos, colores, insignias) y nada más. Para cambiar su aspecto, solo aquí.
- `apps/web/src/screen`: mesa, animación, marcador y controles.
- `apps/infra`: Alchemy para una web estática en Cloudflare. Solo declarado: no despliegues ni busques credenciales.

Una partida es `{ seed, moves }`: la mesa sale de repetir las jugadas. Guardar, recargar, deshacer y repetir reparto son eso mismo.

Effect lleva el estado, las jugadas y el guardado. Dentro del bucle por fotograma, solo PixiJS y GSAP.

PixiJS solo dibuja. Encima de cada carta hay un botón transparente (`hands.ts`) que recibe ratón, dedo, teclado y lector de pantalla.

## Órdenes

- `bun install`, `bun run dev`
- `bun run check`: tipos, lint, formato, tests y prueba de que la valla muerde. Lo pasa Husky en cada commit; no te lo saltes.
- `bun run fix`: arregla lint y formato.
- `bun run test:python`: compara el máximo de 300 repartos con los del simulador en Python (guardados en `packages/rules/test/fixtures`). Pásalo si tocas las reglas.
- `bun run build:single`: deja `apps/web/dist-single/index.html`, que se abre sin red ni servidor.

## Antes de escribir código

- Lee la skill `effect` y las traits de `.agents/traits`.
- Esquemas: `const XSchema` y `type X = typeof XSchema.Type`. Módulos importados como espacio de nombres (`import * as Round`).
- Un cambio de pantalla se mira en un navegador, en escritorio y a 390 px, también con «reducir movimiento».
