import type * as Card from "@girazo/rules/card";

import type { Glyph } from "../src/art/drawings.ts";

/** The hand-written half of docs/CARTAS.md. The rest comes from the game. */
export const groups = {
  Scoring: {
    intro: "Lo que hacen es sumar, y casi todas dependen de cuándo las giras.",
    title: "Sumar o multiplicar",
  },
  TurnEnd: {
    intro:
      "Suman al terminar cada turno según cómo acaben. También lo hacen Viento y Cereza, si acaban giradas.",
    title: "Sumar al acabar el turno",
  },
  Straightening: {
    intro:
      "Levantan otras cartas para volver a usarlas. Menos Arco, todas pagan el precio y lo suben.",
    title: "Enderezar otras",
  },
  Returning: {
    intro:
      "Dan puntos al enderezarse ellas mismas. Los cobras al final de la jugada, cuando ya se ha movido todo, y Cereza los dobla si está esperando.",
    title: "Sumar al enderezarse",
  },
  Moving: {
    intro:
      "Cambian qué cartas hay en la mesa, donde caben 9. Las cartas de tu mazo que se descartan vuelven en la ronda siguiente. Boca también descarta, para pagar.",
    title: "Traer y descartar cartas",
  },
  Ice: {
    intro:
      "Ponen o quitan hielo. También congela Semilla, para pagar, y suma con ello Iglú.",
    title: "Hielo",
  },
  Passive: {
    intro:
      "Además de sumar al girarlas, reaccionan solas a lo que les pasa a otras cartas, aunque estén congeladas (menos Yoyó, que con hielo no se levanta). Ninguna reacciona a sí misma, pero dos copias sí reaccionan la una a la otra. Cereza no dobla esos puntos ni se gasta con ellos.",
    title: "Pasivas",
  },
} as const;

export type Group = keyof typeof groups;

export interface Guide {
  /** What changes a play and the game does not say on the card. */
  readonly detail: string;
  readonly group: Group;
  readonly partners: readonly Card.Kind[];
  readonly reason: string;
}

export const guides: Record<Card.Kind, Guide> = {
  Star: {
    detail: "Da siempre lo mismo, en cualquier orden.",
    group: "Scoring",
    partners: ["Spider", "Broom"],
    reason: "una vez girada, es buena candidata para congelarla o descartarla.",
  },
  Flower: {
    detail:
      "Gírala la última. Una sola carta enderezada, aunque esté congelada, ya te deja sin el +2.",
    group: "Scoring",
    partners: ["Rain", "Wind", "Cherry"],
    reason:
      "Lluvia y Viento dejan más cartas giradas, y Cereza dobla la suma entera.",
  },
  Sun: {
    detail:
      "Cuenta todas las cartas, también él mismo, las congeladas y las efímeras. Como mucho, 9.",
    group: "Scoring",
    partners: ["Cloud", "Rain", "Butterfly"],
    reason: "llenan la mesa antes de girarlo.",
  },
  Mountain: {
    detail:
      "Gírala la primera, antes que las demás. Una carta congelada también cuenta, si está enderezada.",
    group: "Scoring",
    partners: ["Eye", "Cloud", "Bubble"],
    reason: "dejan más cartas enderezadas.",
  },
  Lightning: {
    detail:
      "Déjalo para el final. Cada carta cuenta una sola vez, aunque ya no esté en la mesa. Si lo enderezas y lo giras otra vez en el mismo turno, se cuenta a sí mismo. No cuentan las que llegan giradas con Lluvia ni las que ya estaban giradas de turnos anteriores.",
    group: "Scoring",
    partners: ["Arch", "Wind", "Spark"],
    reason:
      "Arco permite usarlo dos veces; Viento y Chispa añaden dos cartas giradas cada una, si giras también la Estrella.",
  },
  Scales: {
    detail: "El precio es 2 justo después del primer pago del turno.",
    group: "Scoring",
    partners: ["Wave", "Cloud", "Key"],
    reason: "con un solo pago dejan el precio en 2.",
  },
  Spiral: {
    detail: "Llega al máximo con el precio en 4, después de tres pagos.",
    group: "Scoring",
    partners: ["RedArrows", "Wave", "Cloud"],
    reason: "suben el precio en el mismo turno.",
  },
  Wind: {
    detail:
      "Si hay otra carta enderezada sin congelar, estás obligado a girar una y pierdes su efecto. Si no hay ninguna, suma igual.",
    group: "Scoring",
    partners: ["Flower", "Lightning", "Lantern"],
    reason: "deja dos cartas giradas de una vez.",
  },
  Cherry: {
    detail:
      "Girarla no suma ni gasta el ×2 que deja. Se lo lleva la primera jugada que sume, aunque sean pocos puntos, y caduca al acabar el turno. Dobla la jugada entera: si Llama endereza a Muelle y a Peonza, se doblan las dos. Lo que suman las pasivas por otras cartas y lo del final del turno no se dobla ni lo gasta. Otra Cereza lo sube a ×4, y de ahí no pasa.",
    group: "Scoring",
    partners: ["Arch", "Flower", "Mountain"],
    reason:
      "Arco la levanta para llegar a ×4; Flor y Montaña dan sumas grandes que doblar.",
  },
  Eye: {
    detail:
      "Girarlo da 2, pero si se queda girado pierdes los 3 del final. Enderezado suma en todos los turnos, también congelado.",
    group: "TurnEnd",
    partners: ["Arch", "Spider", "Heron"],
    reason:
      "Arco lo levanta después de girarlo, Araña puede congelarlo enderezado sin que deje de sumar y Garza lo cuenta.",
  },
  Heron: {
    detail:
      "Eliges entre 4 puntos ahora o dejarla enderezada y cobrar cada turno: con una sola compañera ya son 6. Los 5 de compañía no crecen con más cartas. Cuenta también las congeladas y las efímeras.",
    group: "TurnEnd",
    partners: ["Eye", "Cloud", "Bubble"],
    reason: "son cartas que se quedan enderezadas, o que las traen.",
  },
  Trident: {
    detail:
      "El precio tiene que ser justo 3: acaba así si pagas dos veces en el turno. Vale también si ya estaba girado de un turno anterior.",
    group: "TurnEnd",
    partners: ["RedArrows", "GreenArrows", "Scales"],
    reason:
      "enderezar dos con Llama o Semilla deja el precio en 3, y Balanza aprovecha el paso por 2.",
  },
  Arch: {
    detail:
      "Ni paga el precio ni lo sube. No endereza otro Arco, tampoco una copia, ni una carta congelada. Si no hay a quién enderezar, se puede girar igual.",
    group: "Straightening",
    partners: ["Spring", "Cherry", "Lightning"],
    reason: "ganan mucho al usarse otra vez, y aquí sale gratis.",
  },
  RedArrows: {
    detail:
      "Enderezar dos cuesta dos precios seguidos: 1 + 2 = 3 al empezar el turno. Tienes que tener los 3 antes: lo que sumen al levantarse llega después de pagar.",
    group: "Straightening",
    partners: ["Spring", "Top", "Trident"],
    reason:
      "Muelle y Peonza suman al levantarse, y con dos pagos Tridente queda a precio 3.",
  },
  GreenArrows: {
    detail:
      "Vale congelar cualquiera: girada, enderezada, ya congelada, la propia Semilla o las que enderezas. Cada carta paga una sola vez por activación: a precio 1, enderezar dos pide congelar 3. Una carta que ya estaba congelada puede pagar, pero no enderezarse. En el último turno, congelar no te quita nada después.",
    group: "Straightening",
    partners: ["Igloo", "Moon", "Eye"],
    reason:
      "Iglú suma por cada carta que congelas, Luna las libera y Ojo enderezado sigue sumando con hielo.",
  },
  Key: {
    detail:
      "Paga antes de cobrar: no puedes usar los puntos que va a dar. Con el precio en 3 recuperas lo pagado y ganas 2.",
    group: "Straightening",
    partners: ["Cloud", "Wave", "Spring"],
    reason:
      "Nube y Ola suben el precio hasta 3, y Muelle suma 4 más al levantarse.",
  },
  Mouth: {
    detail:
      "Con el precio en 1 o en 2 descarta una carta; en 3, dos. Puede ser la propia Boca, pero no la que endereza. El precio sube 1, como siempre.",
    group: "Straightening",
    partners: ["Butterfly", "Spark", "Lightning"],
    reason:
      "puedes pagar con una efímera ya usada, y Rayo cuenta las giradas aunque las descartes.",
  },
  Wave: {
    detail:
      "Puedes repetir mientras puedas pagar, si no está congelada. Volver a usarla deja 2 puntos a precio 1, 1 a precio 2 y nada a precio 3. Con Cereza esperando, enderezarla gasta el ×2 en ese +1.",
    group: "Returning",
    partners: ["Spiral", "Scales", "Bell"],
    reason:
      "Espiral y Balanza aprovechan que sube el precio, y Campana suma cada vez que se levanta.",
  },
  Spring: {
    detail:
      "Los 4 llegan al enderezarlo, también gratis, aunque después no lo gires. Llegar enderezado a la mesa no cuenta. Con Cereza esperando son 8, y el ×2 se gasta ahí.",
    group: "Returning",
    partners: ["Arch", "RedArrows", "Key"],
    reason: "cada vez que lo levantan son 4 puntos, y 2 más si lo giras.",
  },
  Top: {
    detail:
      "Levántala antes de girar las demás: se cuenta a sí misma y a las que están enderezadas al final de la jugada, también congeladas o efímeras, el Yoyó que se levanta detrás y la otra que enderece Llama. Con dos compañeras llega al máximo. Suma también si la enderezas gratis, pero no por llegar enderezada a la mesa.",
    group: "Returning",
    partners: ["RedArrows", "Eye", "Heron"],
    reason:
      "Llama la levanta mientras Ojo y Garza, que quieren seguir enderezados, la hacen valer más.",
  },
  Cloud: {
    detail:
      "Puedes pagar las veces que quieras, aunque esté girada o congelada. Cada pago sube el precio. La carta que robas es la que iba a llegar en un turno siguiente. No se puede con la mesa llena o el mazo vacío.",
    group: "Moving",
    partners: ["Sun", "Mountain", "Scales"],
    reason:
      "una carta más, y enderezada, para Sol y Montaña, y un pago que deja a Balanza en precio 2.",
  },
  Rain: {
    detail:
      "Llegan giradas, así que no hacen nada hasta enderezarlas. Gastas cartas de los turnos siguientes. Rayo y Farol no las cuentan. Si solo cabe o queda una carta, robas una; si no hay ninguna, sumas igual.",
    group: "Moving",
    partners: ["Flower", "Sun", "RedArrows"],
    reason: "Flor y Sol las cuentan al momento, y Llama las pone en uso.",
  },
  Bubble: {
    detail:
      "Gírala pronto: las que trae solo duran este turno. Se va primero y deja libre su hueco. Si solo cabe o queda una carta, robas una. Con el mazo vacío no se puede girar.",
    group: "Moving",
    partners: ["Mountain", "Lightning", "Heron"],
    reason:
      "dos cartas enderezadas más para Montaña y Garza, o para girarlas antes de Rayo.",
  },
  Spark: {
    detail:
      "Gírala antes de traer otras efímeras para no perder el +2. La Estrella no sale del mazo y llega enderezada. Con la mesa llena no se puede girar.",
    group: "Moving",
    partners: ["Lightning", "Broom", "Mouth"],
    reason:
      "son dos cartas giradas para Rayo, y la Estrella ya usada es buena para descartarla.",
  },
  Butterfly: {
    detail:
      "Puede copiar una carta girada o congelada: la copia llega enderezada y sin hielo. No copia otra Mariposa, y con la mesa llena no hace nada.",
    group: "Moving",
    partners: ["Cherry", "Eye", "Lightning"],
    reason:
      "otra Cereza llega a ×4, una copia de Ojo enderezada suma 3 antes de irse y la de Rayo es un segundo remate.",
  },
  Broom: {
    detail:
      "Descarta una que ya hayas usado, aunque esté congelada o sea efímera. Además deja sitio en la mesa para otra. Si no hay otra girada, puedes girar Escoba, pero no suma.",
    group: "Moving",
    partners: ["Spark", "Butterfly", "Rain"],
    reason:
      "las efímeras se iban a ir igual, y Lluvia trae giradas que puedes descartar.",
  },
  Spider: {
    detail:
      "Vale cualquier otra carta, también una ya congelada. Si está enderezada, no podrás girarla ni este turno ni el siguiente. Si Araña está sola, suma igual. También puedes girarla sin elegir a nadie, pero entonces no suma.",
    group: "Ice",
    partners: ["Igloo", "Moon", "Eye"],
    reason:
      "Iglú suma 4 más, Luna libera la carta y Ojo enderezado sigue sumando con hielo.",
  },
  Moon: {
    detail:
      "Cuenta el hielo de todas, giradas y enderezadas, y cada una se queda como estaba. Cereza dobla la suma entera. Muelle y Peonza no cobran al descongelarse.",
    group: "Ice",
    partners: ["GreenArrows", "Spider", "Igloo"],
    reason:
      "cuanto más hielo hay, más suma, y las cartas libres pueden volver a dar puntos a Iglú.",
  },
  Bell: {
    detail:
      "Cuenta todas las formas de enderezar: pagando, con Arco, Ola y Yoyó. Llegar enderezada a la mesa no cuenta. Suma igual si Campana está girada.",
    group: "Passive",
    partners: ["Yoyo", "RedArrows", "Wave"],
    reason:
      "Yoyó añade otra enderezada cada vez, y Llama y Ola enderezan varias veces por turno.",
  },
  Lantern: {
    detail:
      "Gíralo el último: girado deja de sumar por las demás. Vale cómo queda al final de la jugada: si Llama lo levanta, suma por el giro de Llama. Cuenta la carta que gira Viento, pero no las que llegan giradas con Lluvia.",
    group: "Passive",
    partners: ["Wind", "RedArrows", "Arch"],
    reason: "Viento son dos giros, y Llama y Arco permiten girar más cartas.",
  },
  Yoyo: {
    detail:
      "Ni paga el precio ni lo sube, y congelado no se endereza. Gíralo antes de enderezar otra carta, o no habrá nada que levantar. Se endereza antes de cobrar, así que Peonza lo cuenta.",
    group: "Passive",
    partners: ["Arch", "Wave", "Bell"],
    reason:
      "cada carta que levantan Arco u Ola levanta también a Yoyó, y Campana suma por las dos.",
  },
  Igloo: {
    detail:
      "Funciona igual enderezado que girado. Volver a congelar una carta ya congelada no suma. Si se congela él mismo, no suma por eso.",
    group: "Passive",
    partners: ["GreenArrows", "Spider", "Moon"],
    reason:
      "a precio 1, Semilla da hasta 12 puntos congelando 3; Araña da 4; Luna deja las cartas listas para congelarlas otra vez.",
  },
};

/** No card of today has a lock, and the pile is only in the menu. */
type CardGlyph = Exclude<Glyph, "Lock" | "Pile">;

export const signs: Record<CardGlyph, string> = {
  Turn: "Usar una carta enderezada. Se queda girada hasta que algo la enderece.",
  Straighten:
    "Ponerla otra vez recta, para volver a usarla. Desde el turno 2, una es gratis al empezar.",
  Upright: "Sin girar. Así llegan casi todas.",
  Freeze:
    "Hielo: la carta no se gira ni se endereza hasta que acabe el turno siguiente. Luna lo quita.",
  Ephemeral:
    "Se descarta al final del turno, después de sumar. Mientras está, ocupa sitio.",
  Purse: "Pagar con puntos de la ronda.",
  Place: "Poner en la mesa la primera carta del mazo, enderezada.",
  PlaceTurned: "Lo mismo, pero llega girada y sin activarse.",
  Remove:
    "Fuera de la mesa en lo que queda de ronda. Las de tu mazo vuelven en la siguiente.",
  Clone: "Poner una copia efímera, enderezada.",
};
