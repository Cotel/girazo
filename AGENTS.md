# Girazo

Juego de cartas para navegador. Una partida son 8 rondas de 4 turnos.

- **Reglas:** mandan `reglas-primera-version.md` (la ronda y las 6 cartas iniciales) y `reglas-partida-completa.md` (las 8 rondas, los puntos que pide cada una y las 12 cartas nuevas). Donde se contradigan, vale la segunda. No se cambian sin permiso de Miguel; ante una duda, la opción más simple, y se cuenta al entregar.
- **Aspecto:** mesa como `moodboards/tinta/Fuga.png`; cartas como la lámina A3 (`cartas/sistema.md`), con un solo borde y sin rayado. `moodboards/`, `icono/` y `cartas/` son de solo lectura y no están en git: añade ficheros por su nombre, nunca `git add -A`.
- **Git:** repositorio solo local. Sin remoto y sin subirlo a ningún sitio.

## Dónde está cada cosa

- `packages/rules`: las reglas, puras. No importan nada de la pantalla ni usan nada del navegador; lo impide el lint (`oxlint.config.ts`).
- `packages/rules/src/activation.ts`: las opciones de Llama, Arco y Semilla con su coste entero, y su traducción a las jugadas de `round.ts`. No añade reglas.
- `packages/rules/src/run.ts`: las 8 rondas, sus objetivos y la elección de carta. `fate.ts` echa toda la suerte al empezar (ofertas y barajados), así lo demás es puro.
- `apps/web/src/art`: el dibujo de las cartas y nada más. `card-text.ts` tiene lo escrito (mesa y visualizador), `svg/` los dibujos copiados de `cartas/`. Para cambiar su aspecto, solo aquí.
- `apps/web/src/selection.ts`: mirar, elegir y activar. Mirar nunca juega; con el dedo, tocar es mirar.
- `apps/web/src/tutorial.ts`: la semilla del tutorial y sus pasos. Añadir uno es añadir un elemento a `steps`: cuándo le toca y qué dice. Es una partida normal que no se guarda; lo pinta `screen/coach.ts`.
- `apps/web/src/screen`: mesa, animación, marcador, visualizador (`viewer.ts`), elección entre rondas (`chooser.ts`) y controles. Las cartas se siguen por su `id`, no por su sitio: Boca y los clones quitan cartas.
- `apps/infra`: Alchemy para una web estática en Cloudflare. Se publica solo cuando Miguel lo pide, con su sesión, y sin buscar credenciales. Cómo: `apps/infra/PUBLICAR.md`.
- `apps/web/public`: iconos, imagen al compartir y cabeceras (`_headers`) de la web publicada. El HTML único no los lleva.

Una partida es `{ seed, moves }`: la mesa sale de repetir las jugadas. Guardar, recargar, deshacer y repetir reparto son eso mismo.

Effect lleva el estado, las jugadas y el guardado. Dentro del bucle por fotograma, solo PixiJS y GSAP.

PixiJS solo dibuja. Encima de cada carta hay un botón transparente (`hands.ts`) que recibe ratón, dedo, teclado y lector de pantalla.

## Órdenes

- `bun install`, `bun run dev`
- `bun run check`: tipos, lint, formato, tests y prueba de que la valla muerde. Lo pasa Husky en cada commit; no te lo saltes.
- `bun run fix`: arregla lint y formato.
- `bun run test:python`: compara el máximo de 300 repartos con los del simulador en Python (guardados en `packages/rules/test/fixtures`). Pásalo si tocas las reglas.
- `bun run test:simulator`: compara 800 turnos al azar con las 18 cartas con los del simulador en C++ (guardados en los mismos fixtures). Pásalo también si tocas las reglas.
- `bun run build:single`: deja `apps/web/dist-single/index.html`, que se abre sin red ni servidor.

## Antes de escribir código

- Lee la skill `effect` y las traits de `.agents/traits`.
- Esquemas: `const XSchema` y `type X = typeof XSchema.Type`. Módulos importados como espacio de nombres (`import * as Round`).
- Un cambio de pantalla se mira en un navegador, en escritorio y a 390 px, también con «reducir movimiento».
