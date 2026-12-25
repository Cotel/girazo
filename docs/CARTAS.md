<!-- Lo escribe `bun run cards`. No lo edites aquí: los detalles y las combinaciones están en apps/web/test/card-guide.ts y lo demás sale del juego. -->

# Cartas de Girazo

Son 32. El mazo inicial tiene 7 cartas y en la tienda se ofrecen 30: todas menos Ojo y Estrella.

- [Todas las cartas](#todas-las-cartas)
- [Iconos y palabras](#iconos-y-palabras)
- [Sumar o multiplicar](#sumar-o-multiplicar)
- [Sumar al acabar el turno](#sumar-al-acabar-el-turno)
- [Enderezar otras](#enderezar-otras)
- [Sumar al enderezarse](#sumar-al-enderezarse)
- [Traer y quitar cartas](#traer-y-quitar-cartas)
- [Hielo](#hielo)
- [Pasivas](#pasivas)

## Todas las cartas

Los costes son los del principio del turno, con el precio en 1. «Inicial» dice cuántas copias lleva el mazo con el que empiezas.

| Dibujo | Carta | Lo que lleva escrito | Grupo | Dónde sale |
| --- | --- | --- | --- | --- |
| <img src="cartas/estrella.svg" width="44" alt="Estrella"> | [Estrella](#estrella) | <img src="cartas/girar.svg" width="24" alt="girar">: +3<br>puntos | [Sumar o multiplicar](#sumar-o-multiplicar) | Inicial ×2 |
| <img src="cartas/flor.svg" width="44" alt="Flor"> | [Flor](#flor) | <img src="cartas/girar.svg" width="24" alt="girar">: +1/girada<br>+2 si todas | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/sol.svg" width="44" alt="Sol"> | [Sol](#sol) | <img src="cartas/girar.svg" width="24" alt="girar">: +1<br>por carta en mesa | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/montana.svg" width="44" alt="Montaña"> | [Montaña](#montaña) | <img src="cartas/girar.svg" width="24" alt="girar">: +1, +2<br>por otra <img src="cartas/de-pie.svg" width="24" alt="de pie"> | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/rayo.svg" width="44" alt="Rayo"> | [Rayo](#rayo) | <img src="cartas/girar.svg" width="24" alt="girar">: +3, +1/carta<br>ya girada este turno | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/balanza.svg" width="44" alt="Balanza"> | [Balanza](#balanza) | <img src="cartas/girar.svg" width="24" alt="girar">: +3<br>+7 a precio 2 | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/espiral.svg" width="44" alt="Espiral"> | [Espiral](#espiral) | <img src="cartas/girar.svg" width="24" alt="girar">: 2 × precio<br>máx. 8 | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/viento.svg" width="44" alt="Viento"> | [Viento](#viento) | <img src="cartas/girar.svg" width="24" alt="girar">: <img src="cartas/girar.svg" width="24" alt="girar"> 1, +6<br>Acaba girada +1 | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/cereza.svg" width="44" alt="Cereza"> | [Cereza](#cereza) | <img src="cartas/girar.svg" width="24" alt="girar">: ×2, máx. ×4<br>Acaba girada +2 | [Sumar o multiplicar](#sumar-o-multiplicar) | Ofertas |
| <img src="cartas/ojo.svg" width="44" alt="Ojo"> | [Ojo](#ojo) | <img src="cartas/girar.svg" width="24" alt="girar">: +2<br>Acaba <img src="cartas/de-pie.svg" width="24" alt="de pie"> +3 | [Sumar al acabar el turno](#sumar-al-acabar-el-turno) | Inicial ×2 |
| <img src="cartas/garza.svg" width="44" alt="Garza"> | [Garza](#garza) | <img src="cartas/girar.svg" width="24" alt="girar">: +4<br>Acaba <img src="cartas/de-pie.svg" width="24" alt="de pie"> +1 por otra <img src="cartas/de-pie.svg" width="24" alt="de pie"> +5 si hay alguna | [Sumar al acabar el turno](#sumar-al-acabar-el-turno) | Ofertas |
| <img src="cartas/tridente.svg" width="44" alt="Tridente"> | [Tridente](#tridente) | <img src="cartas/girar.svg" width="24" alt="girar">: +3<br>Acaba girado a precio 3: +5 | [Sumar al acabar el turno](#sumar-al-acabar-el-turno) | Ofertas |
| <img src="cartas/arco.svg" width="44" alt="Arco"> | [Arco](#arco) | <img src="cartas/girar.svg" width="24" alt="girar">: <img src="cartas/enderezar.svg" width="24" alt="enderezar"> 1<br>salvo Arco | [Enderezar otras](#enderezar-otras) | Inicial ×1 · Ofertas |
| <img src="cartas/llama.svg" width="44" alt="Llama"> | [Llama](#llama) | <img src="cartas/girar.svg" width="24" alt="girar">, 1 <img src="cartas/moneda.svg" width="24" alt="puntos">: <img src="cartas/enderezar.svg" width="24" alt="enderezar"> 1<br><img src="cartas/girar.svg" width="24" alt="girar">, 3 <img src="cartas/moneda.svg" width="24" alt="puntos">: <img src="cartas/enderezar.svg" width="24" alt="enderezar"> 2 | [Enderezar otras](#enderezar-otras) | Inicial ×1 · Ofertas |
| <img src="cartas/brote.svg" width="44" alt="Semilla"> | [Semilla](#semilla) | <img src="cartas/girar.svg" width="24" alt="girar">, 1 <img src="cartas/congelar.svg" width="24" alt="congelar">: <img src="cartas/enderezar.svg" width="24" alt="enderezar"> 1<br><img src="cartas/girar.svg" width="24" alt="girar">, 3 <img src="cartas/congelar.svg" width="24" alt="congelar">: <img src="cartas/enderezar.svg" width="24" alt="enderezar"> 2 | [Enderezar otras](#enderezar-otras) | Inicial ×1 · Ofertas |
| <img src="cartas/llave.svg" width="44" alt="Llave"> | [Llave](#llave) | <img src="cartas/girar.svg" width="24" alt="girar">, 1 <img src="cartas/moneda.svg" width="24" alt="puntos">: <img src="cartas/enderezar.svg" width="24" alt="enderezar"> 1<br>+2, desde 3: +5 | [Enderezar otras](#enderezar-otras) | Ofertas |
| <img src="cartas/boca.svg" width="44" alt="Boca"> | [Boca](#boca) | <img src="cartas/girar.svg" width="24" alt="girar">, 1 <img src="cartas/quitar.svg" width="24" alt="quitar de la mesa">: <img src="cartas/enderezar.svg" width="24" alt="enderezar"> 1<br>+4 puntos | [Enderezar otras](#enderezar-otras) | Ofertas |
| <img src="cartas/ola.svg" width="44" alt="Ola"> | [Ola](#ola) | <img src="cartas/girar.svg" width="24" alt="girar">: +2<br><img src="cartas/enderezar.svg" width="24" alt="enderezar">, 1 <img src="cartas/moneda.svg" width="24" alt="puntos">: +1 | [Sumar al enderezarse](#sumar-al-enderezarse) | Ofertas |
| <img src="cartas/muelle.svg" width="44" alt="Muelle"> | [Muelle](#muelle) | <img src="cartas/girar.svg" width="24" alt="girar">: +2<br>Al <img src="cartas/enderezar.svg" width="24" alt="enderezar"> +4 | [Sumar al enderezarse](#sumar-al-enderezarse) | Ofertas |
| <img src="cartas/peonza.svg" width="44" alt="Peonza"> | [Peonza](#peonza) | <img src="cartas/girar.svg" width="24" alt="girar">: +2<br>Al <img src="cartas/enderezar.svg" width="24" alt="enderezar"> +2 por otra <img src="cartas/de-pie.svg" width="24" alt="de pie">, máx. 6 | [Sumar al enderezarse](#sumar-al-enderezarse) | Ofertas |
| <img src="cartas/nube.svg" width="44" alt="Nube"> | [Nube](#nube) | <img src="cartas/girar.svg" width="24" alt="girar">: +1<br>1 <img src="cartas/moneda.svg" width="24" alt="puntos">: <img src="cartas/poner.svg" width="24" alt="robar"> 1 | [Traer y quitar cartas](#traer-y-quitar-cartas) | Ofertas |
| <img src="cartas/lluvia.svg" width="44" alt="Lluvia"> | [Lluvia](#lluvia) | <img src="cartas/girar.svg" width="24" alt="girar">: <img src="cartas/poner-girada.svg" width="24" alt="robar girada"> 2, +1<br>del mazo | [Traer y quitar cartas](#traer-y-quitar-cartas) | Ofertas |
| <img src="cartas/pompa.svg" width="44" alt="Pompa"> | [Pompa](#pompa) | <img src="cartas/girar.svg" width="24" alt="girar">, <img src="cartas/quitar.svg" width="24" alt="quitar de la mesa">: <img src="cartas/poner.svg" width="24" alt="robar"> 2 <img src="cartas/reloj.svg" width="24" alt="se va al final del turno"><br>quita esta | [Traer y quitar cartas](#traer-y-quitar-cartas) | Ofertas |
| <img src="cartas/chispa.svg" width="44" alt="Chispa"> | [Chispa](#chispa) | <img src="cartas/girar.svg" width="24" alt="girar">: Estrella <img src="cartas/reloj.svg" width="24" alt="se va al final del turno"><br>+2 si no había <img src="cartas/reloj.svg" width="24" alt="se va al final del turno"> | [Traer y quitar cartas](#traer-y-quitar-cartas) | Ofertas |
| <img src="cartas/mariposa.svg" width="44" alt="Mariposa"> | [Mariposa](#mariposa) | <img src="cartas/girar.svg" width="24" alt="girar">: <img src="cartas/clon.svg" width="24" alt="clonar"> 1<br><img src="cartas/reloj.svg" width="24" alt="se va al final del turno"> este turno | [Traer y quitar cartas](#traer-y-quitar-cartas) | Ofertas |
| <img src="cartas/escoba.svg" width="44" alt="Escoba"> | [Escoba](#escoba) | <img src="cartas/girar.svg" width="24" alt="girar">, <img src="cartas/quitar.svg" width="24" alt="quitar de la mesa"> 1: +7<br>otra girada | [Traer y quitar cartas](#traer-y-quitar-cartas) | Ofertas |
| <img src="cartas/arana.svg" width="44" alt="Araña"> | [Araña](#araña) | <img src="cartas/girar.svg" width="24" alt="girar">: 1 <img src="cartas/congelar.svg" width="24" alt="congelar">, +6 | [Hielo](#hielo) | Ofertas |
| <img src="cartas/luna.svg" width="44" alt="Luna"> | [Luna](#luna) | <img src="cartas/girar.svg" width="24" alt="girar">: +2, +2/ <img src="cartas/congelar.svg" width="24" alt="congelar"><br>Quita todo el <img src="cartas/congelar.svg" width="24" alt="congelar"> | [Hielo](#hielo) | Ofertas |
| <img src="cartas/campana.svg" width="44" alt="Campana"> | [Campana](#campana) | <img src="cartas/girar.svg" width="24" alt="girar">: +3<br>Al <img src="cartas/enderezar.svg" width="24" alt="enderezar"> otra +1 | [Pasivas](#pasivas) | Ofertas |
| <img src="cartas/farol.svg" width="44" alt="Farol"> | [Farol](#farol) | <img src="cartas/girar.svg" width="24" alt="girar">: +4<br>Al <img src="cartas/girar.svg" width="24" alt="girar"> otra +1 con esta <img src="cartas/de-pie.svg" width="24" alt="de pie"> | [Pasivas](#pasivas) | Ofertas |
| <img src="cartas/yoyo.svg" width="44" alt="Yoyó"> | [Yoyó](#yoyó) | <img src="cartas/girar.svg" width="24" alt="girar">: +2<br>Al <img src="cartas/enderezar.svg" width="24" alt="enderezar"> otra <img src="cartas/enderezar.svg" width="24" alt="enderezar"> esta | [Pasivas](#pasivas) | Ofertas |
| <img src="cartas/iglu.svg" width="44" alt="Iglú"> | [Iglú](#iglú) | <img src="cartas/girar.svg" width="24" alt="girar">: +3<br>Al <img src="cartas/congelar.svg" width="24" alt="congelar"> otra +4 | [Pasivas](#pasivas) | Ofertas |

## Iconos y palabras

Antes de los dos puntos va el coste. Después, el efecto.

| Icono | Significa | Qué es |
| --- | --- | --- |
| <img src="cartas/girar.svg" width="32" alt="girar"> | girar | Tumbar una carta de pie para usarla. Se queda girada hasta que algo la enderece. |
| <img src="cartas/enderezar.svg" width="32" alt="enderezar"> | enderezar | Ponerla otra vez de pie, para volver a usarla. Desde el turno 2, una es gratis al empezar. |
| <img src="cartas/de-pie.svg" width="32" alt="de pie"> | de pie | Sin girar. Así llegan casi todas. |
| <img src="cartas/congelar.svg" width="32" alt="congelar"> | congelar | Hielo: la carta no se gira ni se endereza hasta que acabe el turno siguiente. Luna lo quita. |
| <img src="cartas/reloj.svg" width="32" alt="se va al final del turno"> | se va al final del turno | Efímera: se va al final del turno, después de sumar. Mientras está, ocupa sitio. |
| <img src="cartas/moneda.svg" width="32" alt="puntos"> | puntos | Pagar con puntos de la ronda. |
| <img src="cartas/poner.svg" width="32" alt="robar"> | robar | Poner en la mesa la primera carta del mazo, de pie. |
| <img src="cartas/poner-girada.svg" width="32" alt="robar girada"> | robar girada | Lo mismo, pero llega girada y sin activarse. |
| <img src="cartas/quitar.svg" width="32" alt="quitar de la mesa"> | quitar de la mesa | Fuera de la mesa hasta la ronda siguiente. |
| <img src="cartas/clon.svg" width="32" alt="clonar"> | clonar | Poner una copia efímera, de pie. |

**Precio.** Empieza en 1 cada turno y es el mismo para toda la mesa. Sube 1 por cada carta que enderezas pagando y cada vez que pagas con Nube. Se paga con lo que diga cada carta: puntos, hielo o cartas. Arco y la enderezada gratis ni lo pagan ni lo suben.

## Sumar o multiplicar

Lo que hacen es sumar, y casi todas dependen de cuándo las giras.

### Estrella

<img src="cartas/estrella.svg" width="72" alt="Estrella">

**Inicial ×2.** Al girarla: suma 3 puntos.

- Da siempre lo mismo, en cualquier orden.
- Combina con [Araña](#araña) y [Escoba](#escoba): una vez girada, es buena candidata para congelarla o quitarla.

### Flor

<img src="cartas/flor.svg" width="72" alt="Flor">

**Ofertas.** Al girarla: suma 1 por carta girada, incluida esta. Si todas quedan giradas, suma 2 puntos más en total.

- Gírala la última. Una sola carta de pie, aunque esté congelada, ya quita el +2.
- Combina con [Lluvia](#lluvia), [Viento](#viento) y [Cereza](#cereza): Lluvia y Viento dejan más cartas giradas, y Cereza dobla la suma entera.

### Sol

<img src="cartas/sol.svg" width="72" alt="Sol">

**Ofertas.** Al girarla: suma 1 por cada carta en la mesa.

- Cuenta todas las cartas, también él mismo, las congeladas y las efímeras. Como mucho, 9.
- Combina con [Nube](#nube), [Lluvia](#lluvia) y [Mariposa](#mariposa): llenan la mesa antes de girarlo.

### Montaña

<img src="cartas/montana.svg" width="72" alt="Montaña">

**Ofertas.** Al girarla: suma 1 punto y 2 más por cada otra carta de pie.

- Gírala la primera, antes de tumbar las demás. Las congeladas de pie también cuentan.
- Combina con [Ojo](#ojo), [Nube](#nube) y [Pompa](#pompa): dejan más cartas de pie.

### Rayo

<img src="cartas/rayo.svg" width="72" alt="Rayo">

**Ofertas.** Al girarla: suma 3 y 1 más por cada carta que ya se haya girado este turno. Cada carta cuenta una sola vez, aunque ya no esté en la mesa.

- Déjalo para el final. Si lo enderezas y lo giras otra vez en el mismo turno, se cuenta a sí mismo. No cuentan las que llegan giradas con Lluvia ni las que ya estaban giradas de turnos anteriores.
- Combina con [Arco](#arco), [Viento](#viento) y [Chispa](#chispa): Arco permite usarlo dos veces; Viento y Chispa añaden dos cartas giradas cada una, si giras también la Estrella.

### Balanza

<img src="cartas/balanza.svg" width="72" alt="Balanza">

**Ofertas.** Al girarla: suma 3 puntos, o 7 si el precio es 2.

- El precio es 2 justo después del primer pago del turno.
- Combina con [Ola](#ola), [Nube](#nube) y [Llave](#llave): con un solo pago dejan el precio en 2.

### Espiral

<img src="cartas/espiral.svg" width="72" alt="Espiral">

**Ofertas.** Al girarla: suma el doble del precio actual. Máximo 8 puntos.

- Llega al máximo con el precio en 4, después de tres pagos.
- Combina con [Llama](#llama), [Ola](#ola) y [Nube](#nube): suben el precio en el mismo turno.

### Viento

<img src="cartas/viento.svg" width="72" alt="Viento">

**Ofertas.** Gira esta carta. Gira otra carta de pie sin activarla y suma 6 puntos. Si no puedes girar otra, sumas igual. Al final de cada turno, si Viento está girada, suma 1 punto.

- Si hay otra carta de pie sin congelar, estás obligado a girar una y pierdes su efecto.
- Combina con [Flor](#flor), [Rayo](#rayo) y [Farol](#farol): deja dos cartas giradas de una vez.

### Cereza

<img src="cartas/cereza.svg" width="72" alt="Cereza">

**Ofertas.** Al girarla: dobla la próxima carta que sume al girarse o enderezarse. Solo este turno. Más Cerezas: hasta ×4. Si acaba un turno girada, +2.

- Girarla no suma ni gasta el ×2 que deja. Se lo lleva la primera jugada que sume, aunque sean pocos puntos, y caduca al acabar el turno. Dobla la jugada entera: si Llama endereza a Muelle y a Peonza, se doblan las dos. Lo que suman las pasivas por otras cartas y lo del final del turno no se dobla ni lo gasta. Tres Cerezas tampoco pasan de ×4.
- Combina con [Arco](#arco), [Flor](#flor) y [Montaña](#montaña): Arco la levanta para llegar a ×4; Flor y Montaña dan sumas grandes que doblar.

## Sumar al acabar el turno

Suman al terminar cada turno según cómo acaben. También lo hacen Viento y Cereza, si acaban giradas.

### Ojo

<img src="cartas/ojo.svg" width="72" alt="Ojo">

**Inicial ×2.** Al girarla: suma 2 puntos. Al final de cada turno, si está de pie, suma 3 puntos.

- Girarlo da 2, pero si se queda girado pierdes los 3 del final. De pie suma en todos los turnos, también congelado.
- Combina con [Arco](#arco), [Araña](#araña) y [Garza](#garza): Arco lo levanta después de girarlo, Araña puede congelarlo de pie sin que deje de sumar y Garza lo cuenta.

### Garza

<img src="cartas/garza.svg" width="72" alt="Garza">

**Ofertas.** Al girarla: suma 4 puntos. Si acaba un turno de pie: +1 por cada otra de pie, y +5 si hay alguna.

- Eliges entre 4 puntos ahora o dejarla de pie y cobrar cada turno: con una sola compañera ya son 6. Los 5 de compañía no crecen con más cartas. Cuenta también las congeladas y las efímeras.
- Combina con [Ojo](#ojo), [Nube](#nube) y [Pompa](#pompa): son cartas que se quedan de pie, o que las traen.

### Tridente

<img src="cartas/tridente.svg" width="72" alt="Tridente">

**Ofertas.** Al girarla: suma 3 puntos. Al final de cada turno, si está girado y el precio es justo 3, suma 5 puntos.

- El precio acaba en 3 si pagas justo dos veces en el turno. Vale también si ya estaba girado de un turno anterior.
- Combina con [Llama](#llama), [Semilla](#semilla) y [Balanza](#balanza): enderezar dos con Llama o Semilla deja el precio en 3, y Balanza aprovecha el paso por 2.

## Enderezar otras

Levantan otras cartas para volver a usarlas. Menos Arco, todas pagan el precio y lo suben.

### Arco

<img src="cartas/arco.svg" width="72" alt="Arco">

**Inicial ×1 · Ofertas.** Gira esta carta. Endereza otra carta que no sea Arco. No paga el precio ni lo sube.

- Tampoco levanta un clon de Arco ni una carta congelada. Si no hay a quién enderezar, se puede girar igual.
- Combina con [Muelle](#muelle), [Cereza](#cereza) y [Rayo](#rayo): ganan mucho al usarse otra vez, y aquí sale gratis.

### Llama

<img src="cartas/llama.svg" width="72" alt="Llama">

**Inicial ×1 · Ofertas.** Gira esta carta y paga 1 punto. Endereza otra carta. O bien: Gira esta carta y paga 3 puntos. Endereza otras 2 cartas. Ya ves el coste total.

- Enderezar dos cuesta dos precios seguidos: 1 + 2 = 3 al empezar el turno. Tienes que tener los 3 antes: lo que sumen al levantarse llega después de pagar.
- Combina con [Muelle](#muelle), [Peonza](#peonza) y [Tridente](#tridente): Muelle y Peonza suman al levantarse, y con dos pagos Tridente queda a precio 3.

### Semilla

<img src="cartas/brote.svg" width="72" alt="Semilla">

**Inicial ×1 · Ofertas.** Gira esta carta y congela 1 carta. Endereza otra carta. O bien: Gira esta carta y congela 3 cartas. Endereza otras 2 cartas. Vale cualquiera: de pie, ya congelada, la propia Semilla o las que enderezas. Congelada no se gira ni se endereza hasta que acabe el turno siguiente.

- Cada carta paga una sola vez por activación: a precio 1, enderezar dos pide congelar 3. Una carta que ya estaba congelada puede pagar, pero no enderezarse. En el último turno, congelar no te quita nada después.
- Combina con [Iglú](#iglú), [Luna](#luna) y [Ojo](#ojo): Iglú suma por cada carta que congelas, Luna las libera y Ojo de pie sigue sumando con hielo.

### Llave

<img src="cartas/llave.svg" width="72" alt="Llave">

**Ofertas.** Gira esta carta y paga 1 punto. Endereza otra carta y suma 2 puntos. Suma 2 puntos si pagas 1 o 2, y 5 si pagas 3 o más.

- Paga antes de cobrar: no puedes usar los puntos que va a dar. Con el precio en 3 recuperas lo pagado y ganas 2.
- Combina con [Nube](#nube), [Ola](#ola) y [Muelle](#muelle): Nube y Ola suben el precio hasta 3, y Muelle suma 4 más al levantarse.

### Boca

<img src="cartas/boca.svg" width="72" alt="Boca">

**Ofertas.** Gira esta carta y quita 1 carta. Endereza otra carta y suma 4 puntos. Quitas una carta menos que el precio, pero al menos una. Puede ser la propia Boca. Quitas cartas solo esta ronda.

- Con el precio en 1 o en 2 quita una carta; en 3, dos. No puede quitar la que endereza. El precio sube 1, como siempre.
- Combina con [Mariposa](#mariposa), [Chispa](#chispa) y [Rayo](#rayo): puedes pagar con una efímera ya usada, y Rayo cuenta las giradas aunque las quites.

## Sumar al enderezarse

Dan puntos al enderezarse ellas mismas. Los cobras al final de la jugada, cuando ya se ha movido todo, y Cereza los dobla si está esperando.

### Ola

<img src="cartas/ola.svg" width="72" alt="Ola">

**Ofertas.** Gira esta carta. Suma 2 puntos. O bien: Endereza esta carta y paga 1 punto. Suma 1 punto.

- Puedes repetir mientras puedas pagar, si no está congelada. Volver a usarla deja 2 puntos a precio 1, 1 a precio 2 y nada a precio 3. Con Cereza esperando, enderezarla gasta el ×2 en ese +1.
- Combina con [Espiral](#espiral), [Balanza](#balanza) y [Campana](#campana): Espiral y Balanza aprovechan que sube el precio, y Campana suma cada vez que se levanta.

### Muelle

<img src="cartas/muelle.svg" width="72" alt="Muelle">

**Ofertas.** Al girarla: suma 2 puntos. Cada vez que se endereza, suma 4 puntos, incluso al hacerlo gratis. Llegar de pie no cuenta.

- Los 4 llegan al levantarlo, aunque después no lo gires. Con Cereza esperando son 8, y el ×2 se gasta ahí.
- Combina con [Arco](#arco), [Llama](#llama) y [Llave](#llave): cada vez que lo levantan son 4 puntos, y 2 más si lo giras.

### Peonza

<img src="cartas/peonza.svg" width="72" alt="Peonza">

**Ofertas.** Al girarla: suma 2 puntos. Cada vez que se endereza, también gratis, suma 2 puntos por cada otra carta de pie, hasta 6.

- Levántala antes de girar las demás: cuenta las que están de pie al final de la jugada, también congeladas o efímeras, el Yoyó que se levanta detrás y la otra que enderece Llama. Con tres llega al máximo.
- Combina con [Llama](#llama), [Ojo](#ojo) y [Garza](#garza): Llama la levanta mientras Ojo y Garza, que quieren seguir de pie, la hacen valer más.

## Traer y quitar cartas

Cambian qué cartas hay en la mesa, donde caben 9. Lo que se quita vuelve en la ronda siguiente. Boca también quita, para pagar.

### Nube

<img src="cartas/nube.svg" width="72" alt="Nube">

**Ofertas.** Gira esta carta. Suma 1 punto. O bien: Paga 1 punto. Roba 1 carta de pie. Puedes pagar para robar las veces que quieras, aunque esté girada o congelada.

- Cada pago sube el precio. La carta que robas es la que iba a llegar en un turno siguiente. No se puede con la mesa llena o el mazo vacío.
- Combina con [Sol](#sol), [Montaña](#montaña) y [Balanza](#balanza): una carta más de pie para Sol y Montaña, y un pago que deja a Balanza en precio 2.

### Lluvia

<img src="cartas/lluvia.svg" width="72" alt="Lluvia">

**Ofertas.** Gira esta carta. Roba 2 cartas giradas y suma 1 punto. Si solo cabe o queda una carta, robas una. Si no hay ninguna, sumas igual.

- Llegan giradas, así que no hacen nada hasta enderezarlas. Gastas cartas de los turnos siguientes. Rayo y Farol no las cuentan.
- Combina con [Flor](#flor), [Sol](#sol) y [Llama](#llama): Flor y Sol las cuentan al momento, y Llama las pone en uso.

### Pompa

<img src="cartas/pompa.svg" width="72" alt="Pompa">

**Ofertas.** Gira y quita esta carta. Roba 2 cartas de pie. Son efímeras. Pompa se va primero y deja libre su hueco. Vuelve en la ronda siguiente. Si solo cabe o queda una carta, robas una. Las que robas se van al final del turno.

- Gírala pronto: las que trae solo duran este turno. Con el mazo vacío no se puede girar.
- Combina con [Montaña](#montaña), [Rayo](#rayo) y [Garza](#garza): dos cartas más de pie para Montaña y Garza, o para girarlas antes de Rayo.

### Chispa

<img src="cartas/chispa.svg" width="72" alt="Chispa">

**Ofertas.** Gira esta carta. Pon una Estrella efímera. Si no había efímeras, suma 2 puntos. La Estrella no sale del mazo. Entra de pie y se va al final del turno.

- Gírala antes de traer otras efímeras para no perder el +2. Con la mesa llena no se puede girar.
- Combina con [Rayo](#rayo), [Escoba](#escoba) y [Boca](#boca): son dos cartas giradas para Rayo, y la Estrella ya usada sirve para quitarla.

### Mariposa

<img src="cartas/mariposa.svg" width="72" alt="Mariposa">

**Ofertas.** Gira esta carta. Clona otra carta. El clon entra de pie y se va al final del turno.

- Puede copiar una carta girada o congelada: el clon llega de pie y sin hielo. No copia otra Mariposa, y con la mesa llena no hace nada.
- Combina con [Cereza](#cereza), [Ojo](#ojo) y [Rayo](#rayo): otra Cereza llega a ×4, un clon de Ojo de pie suma 3 antes de irse y el de Rayo es un segundo remate.

### Escoba

<img src="cartas/escoba.svg" width="72" alt="Escoba">

**Ofertas.** Gira esta carta. Quita otra carta girada y suma 7 puntos. Puede estar congelada o ser efímera. La quitas solo esta ronda. Si no hay ninguna, puedes girar Escoba, pero no suma.

- Quita una que ya hayas usado. Además deja sitio en la mesa para otra carta.
- Combina con [Chispa](#chispa), [Mariposa](#mariposa) y [Lluvia](#lluvia): las efímeras se iban a ir igual, y Lluvia trae giradas que puedes quitar.

## Hielo

Ponen o quitan hielo. También congela Semilla, para pagar, y suma con ello Iglú.

### Araña

<img src="cartas/arana.svg" width="72" alt="Araña">

**Ofertas.** Gira esta carta. Congela otra carta y suma 6 puntos. Vale cualquier otra carta: de pie, girada o ya congelada. No se gira ni se endereza hasta que acabe el turno siguiente. Si no hay otra, suma igual.

- Si congelas una carta de pie, no podrás girarla ni este turno ni el siguiente. También puedes girar Araña sin elegir a nadie, pero entonces no suma.
- Combina con [Iglú](#iglú), [Luna](#luna) y [Ojo](#ojo): Iglú suma 4 más, Luna libera la carta y Ojo de pie sigue sumando con hielo.

### Luna

<img src="cartas/luna.svg" width="72" alt="Luna">

**Ofertas.** Al girarla: suma 2. Quita todo el hielo y suma 2 por cada carta que descongeles. Las cartas no cambian de posición. Las efímeras se van igual.

- Cuenta el hielo de todas, giradas y de pie. Cereza dobla la suma entera. Muelle y Peonza no cobran al descongelarse.
- Combina con [Semilla](#semilla), [Araña](#araña) y [Iglú](#iglú): cuanto más hielo hay, más suma, y las cartas libres pueden volver a dar puntos a Iglú.

## Pasivas

Además de sumar al girarlas, reaccionan solas a lo que les pasa a otras cartas, aunque estén congeladas (menos Yoyó, que con hielo no se levanta). Ninguna reacciona a sí misma, pero dos copias sí reaccionan la una a la otra. Cereza no dobla esos puntos ni se gasta con ellos.

### Campana

<img src="cartas/campana.svg" width="72" alt="Campana">

**Ofertas.** Al girarla: suma 3 puntos. Cada vez que se endereza otra carta, también gratis, suma 1 punto. Da igual si Campana está de pie o girada.

- Cuenta todas las formas de enderezar: pagando, con Arco, Ola y Yoyó. Llegar de pie a la mesa no cuenta.
- Combina con [Yoyó](#yoyó), [Llama](#llama) y [Ola](#ola): Yoyó añade otra enderezada cada vez, y Llama y Ola enderezan varias veces por turno.

### Farol

<img src="cartas/farol.svg" width="72" alt="Farol">

**Ofertas.** Al girarla: suma 4 puntos. Mientras Farol está de pie, cada vez que se gira otra carta suma 1 punto.

- Gírala la última: girada deja de sumar por las demás. Vale cómo queda al final de la jugada: si Llama lo levanta, suma por el giro de Llama. Cuenta la carta que gira Viento, pero no las que llegan giradas con Lluvia.
- Combina con [Viento](#viento), [Llama](#llama) y [Arco](#arco): Viento son dos giros, y Llama y Arco permiten girar más cartas.

### Yoyó

<img src="cartas/yoyo.svg" width="72" alt="Yoyó">

**Ofertas.** Al girarla: suma 2 puntos. Cuando se endereza otra carta, Yoyó también se endereza, gratis. Congelado, no.

- Tampoco sube el precio. Gíralo antes de enderezar otra carta, o no habrá nada que levantar. Se pone de pie antes de cobrar, así que Peonza lo cuenta.
- Combina con [Arco](#arco), [Ola](#ola) y [Campana](#campana): cada carta que levantan Arco u Ola levanta también a Yoyó, y Campana suma por las dos.

### Iglú

<img src="cartas/iglu.svg" width="72" alt="Iglú">

**Ofertas.** Al girarla: suma 3 puntos. Cada vez que otra carta se congela, suma 4 puntos. Si ya estaba congelada, no cuenta.

- Funciona igual de pie que girado. Si se congela él mismo, no suma por eso.
- Combina con [Semilla](#semilla), [Araña](#araña) y [Luna](#luna): a precio 1, Semilla da hasta 12 puntos congelando 3; Araña da 4; Luna deja las cartas listas para congelarlas otra vez.
