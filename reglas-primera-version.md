# Primera versión jugable: una ronda

Estado: reglas y aspecto aprobados por Miguel. Primera ronda pendiente de construir.

## Qué queremos comprobar

Si la mesa que crece crea tensión de un turno a otro. Funciona si, al acabar una ronda, apetece repetirla para jugarla mejor, y si alguna vez duele girar una carta.

## La ronda

1. Barajas las 7 cartas y pones 3 en la mesa, enderezadas.
2. Juegas 4 turnos. Ganas si al final tienes 32 puntos o más.
3. En cada turno a partir del segundo:
   - llega a la mesa la carta de arriba del mazo, enderezada;
   - después eliges una carta girada y la enderezas gratis.
4. Durante el turno giras las cartas que quieras, en el orden que quieras. Solo se puede girar una carta enderezada.
5. Terminas el turno cuando quieras. Las cartas se quedan como están.

Por ronda ves 6 de las 7 cartas. Sabes cuáles quedan en el mazo, pero no su orden.

## Enderezar con cartas

- El precio es común a toda la mesa: la primera carta que enderezas en el turno cuesta 1, la segunda 2, la tercera 3, y así.
- El precio vuelve a 1 al empezar cada turno. Ninguna carta puede bajarlo, fijarlo ni reiniciarlo.
- Cada carta dice con qué se paga ese número. El Arco no lo paga ni lo sube.
- Una carta no puede enderezarse a sí misma.
- La carta gratis del principio del turno no cuenta para el precio.

## Las cartas

| Carta | Copias | Al girarla |
|---|---|---|
| Estrella | 2 | +3 puntos |
| Ojo | 2 | +2 puntos. Si acaba el turno enderezado, +3 |
| Flechas rojas | 1 | Endereza hasta otras dos cartas. Pagas con puntos de la ronda |
| Arco | 1 | Endereza otra carta que no sea un Arco. No paga nada ni sube el precio |
| Flechas verdes | 1 | Endereza hasta otras dos cartas. Pagas congelando cartas de la mesa, las que quieras |

Flor ya no está en el mazo inicial: solo se ofrece en la tienda. Lo decidió Miguel el 24 de diciembre de 2026; antes eran 8 cartas. Las partidas ya empezadas siguen con las 8, y el tutorial también, porque su lección del orden es con Flor. Las cifras de abajo son de antes de este cambio.

Una carta congelada no se mueve: ni se gira ni se endereza hasta que acabe el turno siguiente, salvo si Luna la descongela antes. Lo decidió Miguel el 23 de diciembre de 2026; antes solo se congelaban cartas giradas. En el turno 4 congelar no tiene coste: no resta puntos. Lo decidió Miguel el 22 de diciembre de 2026; antes restaba 2 por carta.

Las Flechas verdes pueden congelar cualquier carta: girada, enderezada o ya congelada, ellas mismas y las que enderezan. Cada carta paga una sola vez por activación, y una congelada no puede ser la que se endereza. Las que quedan enderezadas y congeladas no se giran hasta que acabe el turno siguiente. Lo decidió Miguel el 23 de diciembre de 2026; antes solo valían las giradas, y la que se pagaba a sí misma quedaba libre al acabar ese mismo turno. Las cifras de abajo son de antes de este cambio.

El Arco solo se gira, y endereza otra carta que no sea un Arco. No paga con cartas ni con el precio común, y tampoco lo sube. Una carta congelada sigue sin poder enderezarse. Si no hay a quién enderezar, se puede girar igual. Lo decidió Miguel el 22 de diciembre de 2026; antes pagaba girando otras cartas enderezadas. Las cifras de abajo son de antes de este cambio.

Las tres dudas que pediste están así: Ojo es la renuncia, Flor era el orden mientras estuvo en el mazo inicial, y el uso aparece al elegir qué endereza cada carta.

## Por qué 32 puntos

Simulación de 264 repartos al azar con tres formas de jugar:

| Forma de jugar | Mediana | Llega a 32 |
|---|---|---|
| Sin usar las cartas de flechas | 27 | 28 % |
| Sacar el máximo de cada turno, sin pensar en el siguiente | 33 | 65 % |
| Perfecta, sabiendo qué cartas van a llegar | 36 | 85 % |

El 15 % restante son repartos en los que no se llega ni jugando perfecto. Es un punto de partida: la cifra se ajusta jugando. Esta tabla se midió cuando congelar en el último turno restaba 2.

## Qué queda fuera

- Las 8 rondas, añadir o quitar cartas y las rondas especiales.
- Pagar añadiendo o quitando cartas de la mesa.
- Sonido y cuentas.

## Aspecto

Dirección elegida por Miguel: Fuga (`moodboards/tinta/Fuga.png`). Papel crema, pictogramas de rotulador negro con manchas de color y fondo de tinta en remolino. Las cartas son rectangulares y sin rayado en el borde: de pie o tumbada ya dice si está girada.

Los nombres de las cartas son solo para hablar de ellas; en la mesa se ve el pictograma.
