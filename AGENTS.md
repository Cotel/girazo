# Girazo

Juego de cartas para navegador. Una partida son 8 rondas de 4 turnos.

- **Reglas:** mandan `reglas-primera-version.md` (la ronda y las 6 cartas iniciales) y `reglas-partida-completa.md` (las 8 rondas, los puntos que pide cada una y las 26 cartas nuevas). Donde se contradigan, vale la segunda. No se cambian sin permiso de Miguel; ante una duda, la opción más simple, y se cuenta al entregar.
- **Aspecto:** mesa como `moodboards/tinta/Fuga.png`; cartas como la lámina A3 (`cartas/sistema.md`), con un solo borde y sin rayado. `moodboards/`, `icono/` y `cartas/` son de solo lectura y no están en git: añade ficheros por su nombre, nunca `git add -A`.
- **Letra:** Permanent Marker (`--marker`) en cartas, rótulos, cifras y botones. Rubik (`--neutral`) solo para explicar: ayuda, tutorial y aclaraciones de una carta.
- **Git:** el repositorio es para publicarlo en GitHub, en la cuenta Cotel, con licencia MIT: nada privado en ficheros, mensajes ni firmas (claves, correos, rutas del equipo). Los commits se firman como «Cotel» con su correo `noreply` de GitHub. Solo se sube `main` y solo cuando Miguel lo pide. El GIF y el vídeo del README se regraban únicamente cuando Miguel lo pide. Lo copiado de otras personas se apunta en `PROVENANCE.md`.

## Dónde está cada cosa

- `packages/rules`: las reglas, puras. No importan nada de la pantalla ni usan nada del navegador; lo impide el lint (`oxlint.config.ts`).
- `packages/rules/src/round.ts`: la ronda y cada jugada. Las cartas pasivas están al final: `play` hace la jugada y luego `react` levanta los Yoyós y suma lo de Campana, Farol e Iglú (`watches`). `turnedCards` son las cartas distintas giradas en el turno, que es lo que cuenta Rayo.
- `packages/rules/src/activation.ts`: las opciones de las cartas que eligen a otras, con su coste entero, y su traducción a las jugadas de `round.ts`. No añade reglas.
- `packages/rules/src/run.ts`: las 8 rondas, sus objetivos y lo que pasa entre ellas. `shop.ts` tiene los precios de la tienda y qué tres cartas tocan. `fate.ts` echa toda la suerte al empezar (un barajado de recompensas por ronda y los del mazo), así lo demás es puro.
- `apps/web/src/art`: el dibujo de las cartas y nada más. `card-text.ts` reparte lo escrito en cada carta (mesa y visualizador), `svg/` los dibujos copiados de `cartas/`. Para cambiar su aspecto, solo aquí. Fuera de la mesa, una carta sale de `CardArt.print`, con el mismo papel y borde: no la imites con CSS.
- `apps/web/src/beats.ts`: en qué segundo pasa cada cosa de una jugada. De ahí salen a la vez la animación, el marcador y el sonido: los tiempos se cambian solo aquí. Las cifras viajan a `pointsSpot` (`screen/scoreboard.ts`): para mover el marcador, basta con eso. `tally.ts` dice por qué una carta da esos puntos.
- `apps/web/src/sound`: los efectos se sintetizan (`cue.ts` tiene las recetas y su volumen; `soundtrack.ts`, cuál suena y cuándo; `speaker.ts` es lo único que toca el audio del navegador). `marea.js` es la partitura de la música, tal como llegó: se compone en otro hilo (`music.ts`) y no pasa por el lint.
- `apps/web/src/settings.ts` y `settings-store.ts`: volumen, silencio y movimiento, guardados aparte de la partida. A `screen/motion.ts` se le pregunta si hay que moverse poco, y a nadie más. `settings-desk.ts` guarda antes de avisar a nadie: así recargar enseguida no pierde el cambio.
- `apps/web/src/selection.ts`: mirar, elegir y activar. Mirar nunca juega; con el dedo, tocar es mirar.
- `apps/web/src/language`: todo lo que se lee o se oye, en inglés (`en.ts`) y en español (`es.ts`). Manda el idioma del navegador y, si no lo tenemos, inglés (`locale.ts`). Ninguna pantalla escribe texto suyo. `en.ts` da el tipo: si a otro idioma le falta algo, no compila. Una frase con números es una función que devuelve la frase entera, con `plural.ts`; no se pegan trozos. Un idioma nuevo son tres pasos: copiar `en.ts` y traducirlo, añadirlo a `LocaleSchema` y añadirlo a `catalogs.ts`. La partida guardada no lleva idioma. En inglés, girar es «tap» y enderezar «untap», y la carta está «tapped» o «untapped»; para el dedo en la pantalla, «touch». `index.html` va en inglés, que es lo que leen los buscadores.
- `apps/web/src/tutorial.ts`: la semilla del tutorial y sus pasos. Añadir uno es añadir un elemento a `steps`: cuándo le toca y qué dice. Es una partida normal que no se guarda; lo pinta `screen/coach.ts`, que espera a que se entienda la jugada (`Beats.understoodAt`).
- `apps/web/src/screen`: mesa, animación, marcador, visualizador (`viewer.ts`), tienda entre rondas (`chooser.ts`, también la elección de las partidas de antes), menú de ronda y mazo (`progress-dialog.ts`) y controles. Los números vuelan a donde diga `scoreboard.ts`. `marks.ts` es la tinta que salta, `popups.ts` las cifras y `agenda.ts` lo que falta por pasar: una jugada nueva le da prisa y deshacer lo corta. Las cartas se siguen por su `id`, no por su sitio: Boca y los clones quitan cartas.
- `apps/infra`: Alchemy para los archivos estáticos y el Worker de Cloudflare. Cada subida a `main` se publica también en la web con la sesión de Miguel, sin buscar credenciales. Cómo: `apps/infra/PUBLICAR.md`.
- `apps/infra/history`: historial anónimo, con contrato, observador del navegador, servicio de escritura, D1 y consulta privada. Se conecta desde `apps/infra/alchemy.run.ts`. El juego solo llama a `observer.ts` tras guardar fuera del tutorial. Al cambiar las reglas, sube `edition` en `contract.ts`, actualiza la huella de `history/scripts/edition.test.ts` y mantén la lectura de versiones anteriores. El Worker solo recibe. Al exportar se repiten las partidas y se apartan las de otra versión. No registres datos de la petición ni añadas identificadores de navegador. Cómo probarlo, desconectarlo y consultar en `apps/infra/PUBLICAR.md`.
- `apps/web/public`: iconos, imagen al compartir y cabeceras (`_headers`) de la web publicada. El HTML único no los lleva.

Una partida guarda `{ seed, moves, rewardCount }`. Sin `rewardCount`, `historicalMoves` cuenta las jugadas guardadas antes del cambio de Flor, Luna, Montaña y Sol. Esa partida conserva las 12 recompensas originales. Con 15 incluye Viento, Muelle y Flor; con 23, también Balanza, Chispa, Escoba, Garza, Llave, Peonza, Pompa y Tridente. Con 26 se suman Arco, Llama y Semilla y hay tienda; con 30, las pasivas Campana, Farol, Yoyó e Iglú. Con ellas se fue el candado: Araña congela y Rayo cuenta giradas. Las de antes siguen hasta el final con candado (`WithLocks`), y sus textos salen de `withLocks` en cada idioma (`card-words.ts`). `removalPricing: "Rising"` marca las partidas en las que quitar cuesta 8, 16, 24...; con 30 y sin la marca, siempre 20. Las de antes de la tienda siguen sin ella: añaden una carta o quitan una, gratis. `movesBeforeLocks` y `movesBeforeBubble` cuentan las jugadas hechas antes del candado y antes de esas ocho cartas: se repiten con las reglas de entonces (`Edition`, en `round.ts`). La mesa sale de repetir las jugadas. Guardar, recargar, deshacer y repetir reparto son eso mismo. Rendirse no es una jugada: se guarda al lado (`hasGivenUp`) y cierra la partida desde fuera de las reglas (`apps/web/src/ending.ts`).

Effect lleva el estado, las jugadas y el guardado. Dentro del bucle por fotograma, solo PixiJS y GSAP.

PixiJS solo dibuja. Encima de cada carta hay un botón transparente (`hands.ts`) que recibe ratón, dedo, teclado y lector de pantalla.

## Órdenes

- `bun install`, `bun run dev`
- `bun run check`: tipos, lint, formato, tests y prueba de que la valla muerde. Lo pasa Husky en cada commit; no te lo saltes.
- `bun run fix`: arregla lint y formato.
- `bun run test:python`: compara el máximo de 426 repartos con los del simulador en Python (guardados en `packages/rules/test/fixtures`). Pásalo si tocas las reglas.
- `bun run test:simulator`: compara 1.249 turnos al azar con las 20 cartas de antes, y 1.075 con las 28 que había antes de las pasivas, con los del simulador en C++ (guardados en los mismos fixtures). Son de cuando había candado y se juegan con esas reglas. Pásalo también si tocas las reglas. Indica los dos índices que quedan fuera.
- `bun run test:simulator:heavy`: compara por separado los turnos 945 y 527 (índices desde cero). Pueden necesitar horas y varios GB de memoria.
- `bun run test:turns`: comprueba en medio minuto que ningún turno puede ser infinito, con todas las cartas de `KindSchema`, con candado y sin él. También va dentro de `check`. Si falla o cambias cómo se paga, se gira o se endereza, lee la skill `verify-turns`.
- `bun run history > girazo-history.jsonl` consulta D1 local. `bun run history:stats girazo-history.jsonl` resume las partidas verificadas. Los datos no se añaden a git.
- `bun run build:single`: deja `apps/web/dist-single/index.html`, que se abre sin red ni servidor.

## Antes de escribir código

- Lee la skill `effect` y las traits de `.agents/traits`.
- Los comentarios de código y los nombres de las pruebas, en inglés. Solo lo que el código no puede enseñar.
- Esquemas: `const XSchema` y `type X = typeof XSchema.Type`. Módulos importados como espacio de nombres (`import * as Round`).
- Un cambio de pantalla se mira en un navegador, en escritorio y a 390 px, también con «reducir movimiento». Para abrir el juego, jugar una mesa concreta y capturarla está la skill `verify-girazo`: no escribas otro guion.
