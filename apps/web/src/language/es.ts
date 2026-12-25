import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Option } from "effect";

import type { Glyph } from "../art/drawings.ts";
import { line, sign, text } from "../art/piece.ts";
import type { Piece } from "../art/piece.ts";
import type { CardWords } from "./card-words.ts";
import type {
  Catalog,
  Deal,
  HelpScope,
  NeedyAim,
  Offer,
  Purchase,
  Wording,
} from "./en.ts";
import * as Plural from "./plural.ts";

const plural = Plural.make("es");

const either = Plural.either("es");

const every = Plural.every("es");

const cards = (amount: number) =>
  plural(amount, { one: `${amount} carta`, other: `${amount} cartas` });

const otherCards = (amount: number) =>
  plural(amount, { one: "otra carta", other: `otras ${amount} cartas` });

const others = (amount: number) =>
  plural(amount, { one: "otra", other: `otras ${amount}` });

const points = (amount: number) =>
  plural(amount, { one: `${amount} punto`, other: `${amount} puntos` });

const spaces = (amount: number) =>
  plural(amount, { one: `${amount} hueco`, other: `${amount} huecos` });

const tilted = (amount: number) =>
  plural(amount, { one: `${amount} girada`, other: `${amount} giradas` });

const names: Record<Card.Kind, string> = {
  Arch: "Arco",
  Butterfly: "Mariposa",
  Cherry: "Cereza",
  Cloud: "Nube",
  Eye: "Ojo",
  Flower: "Flor",
  GreenArrows: "Semilla",
  Lightning: "Rayo",
  Moon: "Luna",
  Mountain: "Montaña",
  Mouth: "Boca",
  Rain: "Lluvia",
  RedArrows: "Llama",
  Wind: "Viento",
  Spring: "Muelle",
  Spider: "Araña",
  Spiral: "Espiral",
  Star: "Estrella",
  Sun: "Sol",
  Wave: "Ola",
  Broom: "Escoba",
  Bubble: "Pompa",
  Heron: "Garza",
  Key: "Llave",
  Scales: "Balanza",
  Spark: "Chispa",
  Top: "Peonza",
  Trident: "Tridente",
  Bell: "Campana",
  Lantern: "Farol",
  Yoyo: "Yoyó",
  Igloo: "Iglú",
};

/** What is written under the drawing. */
const captions: Record<Card.Kind, readonly (readonly Piece[])[]> = {
  Arch: [line`salvo Arco`],
  Butterfly: [line`${sign("Ephemeral")} este turno`],
  Cherry: [line`Acaba girada +2`],
  Cloud: [],
  Eye: [line`Acaba ${sign("Upright")} +3`],
  Flower: [line`+2 si todas`],
  GreenArrows: [],
  Lightning: [line`ya girada`, line`este turno`],
  Moon: [line`Quita todo el ${sign("Freeze")}`],
  Mountain: [line`por otra ${sign("Upright")}`],
  Mouth: [line`+4 puntos`],
  Rain: [line`del mazo`],
  RedArrows: [],
  Wind: [line`Acaba girada +1`],
  Spring: [line`Al ${sign("Straighten")} +4`],
  Spider: [],
  Spiral: [line`máx. 8`],
  Star: [line`puntos`],
  Sun: [line`por carta en mesa`],
  Wave: [],
  Broom: [line`otra girada`],
  Bubble: [line`quita esta`],
  Heron: [
    line`Acaba ${sign("Upright")} +1 por otra ${sign("Upright")}`,
    line`+5 si hay alguna`,
  ],
  Key: [line`+2, desde 3: +5`],
  Scales: [line`+7 a precio 2`],
  Spark: [line`+2 si no había ${sign("Ephemeral")}`],
  Top: [
    line`Al ${sign("Straighten")} +2 por`,
    line`otra ${sign("Upright")}, máx. 6`,
  ],
  Trident: [line`Acaba girado`, line`a precio 3: +5`],
  Bell: [line`Al ${sign("Straighten")} otra +1`],
  Lantern: [
    line`Al ${sign("Turn")} otra +1`,
    line`con esta ${sign("Upright")}`,
  ],
  Yoyo: [line`Al ${sign("Straighten")} otra`, line`${sign("Straighten")} esta`],
  Igloo: [line`Al ${sign("Freeze")} otra +4`],
};

/** What a card that only scores does when tilted, split where it reads best. */
const gains: Partial<Record<Card.Kind, readonly string[]>> = {
  Cherry: ["Dobla la próxima carta", "que sume al girarse", "o enderezarse."],
  Eye: ["Suma 2 puntos."],
  Flower: ["Suma 1 por carta girada,", "incluida esta."],
  Lightning: [
    "Suma 3 y 1 más por cada",
    "carta que ya se haya girado",
    "este turno.",
  ],
  Moon: [
    "Suma 2. Quita todo el hielo",
    "y suma 2 por cada carta",
    "que descongeles.",
  ],
  Mountain: ["Suma 1 punto y 2 más", "por cada otra carta de pie."],
  Wind: ["Suma 6 puntos."],
  Spring: ["Suma 2 puntos."],
  Spider: ["Suma 6 puntos."],
  Spiral: ["Suma el doble", "del precio actual."],
  Star: ["Suma 3 puntos."],
  Sun: ["Suma 1 por cada carta", "en la mesa."],
  Heron: ["Suma 4 puntos."],
  Scales: ["Suma 3 puntos, o 7", "si el precio es 2."],
  Top: ["Suma 2 puntos."],
  Trident: ["Suma 3 puntos."],
  Bell: ["Suma 3 puntos."],
  Lantern: ["Suma 4 puntos."],
  Yoyo: ["Suma 2 puntos."],
  Igloo: ["Suma 3 puntos."],
};

/** The small print under the rules of a card. */
const notes: Record<Card.Kind, string> = {
  Arch: "No paga el precio ni lo sube.",
  Butterfly: "El clon entra de pie y se va al final del turno.",
  Cherry:
    "Solo este turno. Más Cerezas: hasta ×4. Si acaba un turno girada, +2.",
  Cloud:
    "Puedes pagar para robar las veces que quieras, aunque esté girada o congelada.",
  Eye: "Al final de cada turno, si está de pie, suma 3 puntos.",
  Flower: "Si todas quedan giradas, suma 2 puntos más en total.",
  GreenArrows:
    "Vale cualquiera: de pie, ya congelada, la propia Semilla o las que enderezas. Congelada no se gira ni se endereza hasta que acabe el turno siguiente.",
  Lightning: "Cada carta cuenta una sola vez, aunque ya no esté en la mesa.",
  Moon: "Las cartas no cambian de posición. Las efímeras se van igual.",
  Mountain: "",
  Mouth:
    "Quitas una carta menos que el precio, pero al menos una. Puede ser la propia Boca. Quitas cartas solo esta ronda.",
  Rain: "Si solo cabe o queda una carta, robas una. Si no hay ninguna, sumas igual.",
  RedArrows: "Ya ves el coste total.",
  Wind: "Si no puedes girar otra, sumas igual. Al final de cada turno, si Viento está girada, suma 1 punto.",
  Spring:
    "Cada vez que se endereza, suma 4 puntos, incluso al hacerlo gratis. Llegar de pie no cuenta.",
  Spider:
    "Vale cualquier otra carta: de pie, girada o ya congelada. No se gira ni se endereza hasta que acabe el turno siguiente. Si no hay otra, suma igual.",
  Spiral: "Máximo 8 puntos.",
  Star: "",
  Sun: "",
  Wave: "",
  Broom:
    "Puede estar congelada o ser efímera. La quitas solo esta ronda. Si no hay ninguna, puedes girar Escoba, pero no suma.",
  Bubble:
    "Pompa se va primero y deja libre su hueco. Vuelve en la ronda siguiente. Si solo cabe o queda una carta, robas una. Las que robas se van al final del turno.",
  Heron:
    "Si acaba un turno de pie: +1 por cada otra de pie, y +5 si hay alguna.",
  Key: "Suma 2 puntos si pagas 1 o 2, y 5 si pagas 3 o más.",
  Scales: "",
  Spark:
    "La Estrella no sale del mazo. Entra de pie y se va al final del turno.",
  Top: "Cada vez que se endereza, también gratis, suma 2 puntos por cada otra carta de pie, hasta 6.",
  Trident:
    "Al final de cada turno, si está girado y el precio es justo 3, suma 5 puntos.",
  Bell: "Cada vez que se endereza otra carta, también gratis, suma 1 punto. Da igual si Campana está de pie o girada.",
  Lantern:
    "Mientras Farol está de pie, cada vez que se gira otra carta suma 1 punto.",
  Yoyo: "Cuando se endereza otra carta, Yoyó también se endereza, gratis. Congelado, no.",
  Igloo:
    "Cada vez que otra carta se congela, suma 4 puntos. Si ya estaba congelada, no cuenta.",
};

/**
 * What changes in the games where Cherry did not double what untapping scores
 * and Heron added nothing for company.
 */
const beforeReturns: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Cherry: {
    gain: ["Dobla la próxima suma", "de una activación este turno."],
    note: "Otra Cereza la dobla otra vez, hasta ×4. Al final de cada turno, si está girada, suma 2 puntos.",
  },
  Heron: {
    caption: [
      line`Acaba ${sign("Upright")}`,
      line`+1 por otra ${sign("Upright")}`,
    ],
    note: "Al final de cada turno, si está de pie, suma 1 punto por cada otra carta de pie.",
  },
};

/**
 * What changes on the cards of the games dealt while there were locks, which
 * keep their rules until they end.
 */
const withLocks: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Broom: {
    note: "Puede estar congelada, tener candado o ser efímera. La quitas solo esta ronda. Si no hay ninguna, puedes girar Escoba, pero no suma.",
  },
  GreenArrows: {
    note: "Vale cualquiera: de pie, ya congelada, con candado, la propia Semilla o las que enderezas. Congelada no se gira ni se endereza hasta que acabe el turno siguiente.",
  },
  Lightning: {
    caption: [line`congela esta`],
    note: "Congela hasta el fin del próximo turno.",
  },
  Moon: {
    caption: [line`Las libera`],
    gain: [
      "Suma 2. Quita todos los",
      "hielos y candados, y suma 2",
      "por cada carta que liberes.",
    ],
  },
  Spider: {
    caption: [line`hasta fin de ronda`],
    note: "Vale cualquier otra carta. Con candado no se endereza. De pie, aún puedes girarla, salvo que esté congelada. Si no hay otra, suma igual.",
  },
};

const signs: Record<Glyph, string> = {
  Freeze: "congelar",
  Clone: "clonar",
  Ephemeral: "se va al final del turno",
  Lock: "candado hasta fin de ronda",
  Pile: "carta en el mazo",
  Place: "robar",
  PlaceTurned: "robar girada",
  Purse: "puntos",
  Remove: "quitar de la mesa",
  Straighten: "enderezar",
  Turn: "girar",
  Upright: "de pie",
};

const straighten = (amount: number) => `Endereza ${otherCards(amount)}.`;

/** Key scores for it; Flame does not. */
const straightenFor = ({ amount, prize }: Offer) =>
  prize > 0
    ? `Endereza ${otherCards(amount)} y suma ${points(prize)}.`
    : straighten(amount);

const choices: Record<Activation.Means, (offer: Offer) => Wording> = {
  Freezing: ({ amount, total }) => ({
    cost: line`${sign("Turn")}, ${sign("Freeze")} ${text(`${cards(total)}:`)}`,
    effect: straighten(amount),
    spoken: `Gira esta carta y congela ${cards(total)}. ${straighten(amount)}`,
  }),
  Chilling: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Congela otra carta y suma 6 puntos.",
    spoken: "Gira esta carta. Congela otra carta y suma 6 puntos.",
  }),
  Cloning: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Clona otra carta.",
    spoken: "Gira esta carta. Clona otra carta.",
  }),
  Turning: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Gira otra carta de pie sin activarla y suma 6 puntos.",
    spoken:
      "Gira esta carta. Gira otra carta de pie sin activarla y suma 6 puntos.",
  }),
  Locking: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Pon candado a otra carta hasta fin de ronda y suma 6 puntos.",
    spoken:
      "Gira esta carta. Pon candado a otra carta hasta fin de ronda y suma 6 puntos.",
  }),
  Points: (offer) => ({
    cost: line`${sign("Turn")}, ${text(`${offer.total}`)} ${sign("Purse")}:`,
    effect: straightenFor(offer),
    spoken: `Gira esta carta y paga ${points(offer.total)}. ${straightenFor(offer)}`,
  }),
  Removing: ({ total }) => ({
    cost: line`${sign("Turn")}, ${sign("Remove")} ${text(`${cards(total)}:`)}`,
    effect: "Endereza otra carta y suma 4 puntos.",
    spoken: `Gira esta carta y quita ${cards(total)}. Endereza otra carta y suma 4 puntos.`,
  }),
  Straightening: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Endereza otra carta que no sea Arco.",
    spoken: "Gira esta carta. Endereza otra carta que no sea Arco.",
  }),
  Sweeping: () => ({
    cost: line`${sign("Turn")}, ${sign("Remove")} 1:`,
    effect: "Quita otra carta girada y suma 7 puntos.",
    spoken: "Gira esta carta. Quita otra carta girada y suma 7 puntos.",
  }),
};

const pour: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Roba 2 cartas giradas y suma 1 punto.",
  spoken: "Gira esta carta. Roba 2 cartas giradas y suma 1 punto.",
};

const burst: Wording = {
  cost: line`${sign("Turn")}, ${sign("Remove")} esta:`,
  effect: "Roba 2 cartas de pie. Son efímeras.",
  spoken: "Gira y quita esta carta. Roba 2 cartas de pie. Son efímeras.",
};

const createStar: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Pon una Estrella efímera. Si no había efímeras, suma 2 puntos.",
  spoken:
    "Gira esta carta. Pon una Estrella efímera. Si no había efímeras, suma 2 puntos.",
};

const tiltCloud: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Suma 1 punto.",
  spoken: "Gira esta carta. Suma 1 punto.",
};

const drawOne = (price: number): Wording => ({
  cost: line`${text(`${price}`)} ${sign("Purse")}:`,
  effect: "Roba 1 carta de pie.",
  spoken: `Paga ${points(price)}. Roba 1 carta de pie.`,
});

const strike: Wording = {
  cost: line`${sign("Turn")}, ${sign("Freeze")} esta:`,
  effect: "Suma 7 puntos.",
  spoken: "Gira y congela esta carta. Suma 7 puntos.",
};

const breakWave: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Suma 2 puntos.",
  spoken: "Gira esta carta. Suma 2 puntos.",
};

const liftWave = (price: number): Wording => ({
  cost: line`${sign("Straighten")} esta, ${text(`${price}`)} ${sign("Purse")}:`,
  effect: "Suma 1 punto.",
  spoken: `Endereza esta carta y paga ${points(price)}. Suma 1 punto.`,
});

const explainObstacle = Activation.Obstructed.$match({
  FewInPile: ({ found, needed }) =>
    found === 0
      ? "No quedan cartas en el mazo"
      : `${plural(found, { one: "Queda", other: "Quedan" })} ${cards(found)} en el mazo. Necesitas ${needed}`,
  FewPoints: ({ needed, points: owned }) =>
    `Tienes ${points(owned)}. Necesitas ${needed}`,
  FewRemovable: ({ amount, missing, total }) =>
    `Quitas ${total} y enderezas ${others(amount)}. Contando Boca, ${plural(missing, { one: "te falta", other: "te faltan" })} ${cards(missing)}`,
  FewSpaces: ({ found, needed }) =>
    found === 0
      ? "La mesa está llena"
      : `Hay ${spaces(found)}. Necesitas ${needed}`,
  FewTargets: ({ found }) =>
    found === 0
      ? "No puedes enderezar otra carta"
      : `Solo puedes enderezar ${cards(found)}`,
  FewToFreeze: ({ missing, total }) =>
    `Congelas ${total}. Contando Semilla, ${plural(missing, { one: "te falta", other: "te faltan" })} ${cards(missing)}`,
  NeverFits: ({ total }) => `No hay sitio para congelar ${cards(total)}`,
});

const nothingToAim: Record<NeedyAim, string> = {
  Cloning: "No hay cartas que puedas clonar",
  Straightening: "No hay cartas que Arco pueda enderezar",
  Sweeping: "No hay otra carta girada",
};

const deals: Record<Activation.Means, (purchase: Purchase) => Deal> = {
  Freezing: ({ amount, total }) => ({
    confirm: `Congelar ${total} y enderezar ${amount}`,
    cost: `Congelas ${cards(total)}.`,
  }),
  Chilling: () => ({
    confirm: "Congelar y sumar",
    cost: "Congelada hasta el final del próximo turno.",
  }),
  Cloning: () => ({
    confirm: "Clonar",
    cost: "El clon entra de pie y dura este turno.",
  }),
  Turning: () => ({
    confirm: "Girar y sumar",
    cost: "La otra carta no se activa.",
  }),
  Locking: () => ({
    confirm: "Poner candado y sumar",
    cost: "No se podrá enderezar en esta ronda.",
  }),
  Points: ({ amount, maybeLeft, total }) => ({
    confirm: `Pagar ${total} y enderezar ${amount}`,
    cost: Option.match(maybeLeft, {
      onNone: () => `Pagas ${points(total)}.`,
      onSome: (left) => `Pagas ${points(total)}. Te quedarán ${left}.`,
    }),
  }),
  Removing: ({ amount, total }) => ({
    confirm: `Quitar ${total} y enderezar ${amount}`,
    cost: `Quitas ${cards(total)} hasta la próxima ronda.`,
  }),
  Straightening: () => ({
    confirm: "Enderezar",
    cost: "Gratis: el precio no sube.",
  }),
  Sweeping: () => ({
    confirm: "Quitar y sumar",
    cost: "La quitas hasta la próxima ronda.",
  }),
};

const throughTurn = (turn: number) => `hasta el final del turno ${turn}`;

const namesOf = ({ canBring }: HelpScope, kinds: readonly Card.Kind[]) =>
  Array.map(Array.filter(kinds, canBring), (kind) => names[kind]);

const ownScores = (scope: HelpScope) => {
  const ending = namesOf(scope, ["Eye", "Heron", "Wind", "Trident", "Cherry"]);
  const returning = namesOf(scope, ["Spring", "Top"]);
  const watching = namesOf(scope, ["Bell", "Lantern", "Igloo"]);

  const cherry = scope.scoresAtEnd
    ? `Cereza dobla entera la próxima jugada que sume puntos: de estos, solo los de ${every(returning)}. Lo que suman ${every(watching)} no gasta el ×2.`
    : "Cereza no duplica estos puntos.";

  const onReturn = plural(returning.length, {
    one: `, y ${every(returning)} cada vez que se endereza, también gratis`,
    other: `, y ${every(returning)} cada vez que se enderezan, también gratis`,
  });

  return Array.join(
    [
      `Algunas cartas suman aparte: ${every(ending)} al final del turno${Array.isReadonlyArrayEmpty(returning) ? "" : onReturn}.`,
      ...(Array.isReadonlyArrayEmpty(watching)
        ? []
        : [`${every(watching)} suman cuando le pasa algo a otra carta.`]),
      cherry,
    ],
    " "
  );
};

const fleeting = ({ canBring }: HelpScope) => {
  const cardsThatLeave = every([
    "los clones de Mariposa",
    ...(canBring("Spark") ? ["la Estrella de Chispa"] : []),
    ...(canBring("Bubble") ? ["las que roba Pompa"] : []),
  ]);

  return `Las cartas efímeras se van al final del turno, después de sumar: ${cardsThatLeave}. Mientras están, ocupan sitio.`;
};

const ice = ({ hasLocks }: HelpScope) =>
  hasLocks
    ? "Una carta congelada no se gira ni se endereza hasta que acabe el turno siguiente. Una con candado no se endereza en toda la ronda, pero de pie aún se puede girar. Puede llevar las dos cosas: mientras dure el hielo, tampoco se gira. Luna quita hielos y candados."
    : "Una carta congelada no se gira ni se endereza hasta que acabe el turno siguiente. Luna quita el hielo.";

const removal = ({ removalPricing }: HelpScope) => {
  const price = `quitar una carta del mazo cuesta ${Shop.removalPriceAfter(0, removalPricing)}`;

  return removalPricing === "Rising"
    ? `${price}, y ${Shop.REMOVAL_STEP} más por cada una que hayas quitado en toda la partida, una vez por tienda`
    : `${price}, una vez por tienda`;
};

export const es: Catalog = {
  cards: {
    flowerGain: "+1/girada",
    beforeReturns,
    bubble: burst,
    captions,
    cherryGain: "×2, máx. ×4",
    choices,
    cloudDraw: drawOne,
    cloudTilt: tiltCloud,
    ephemeral: "Esta carta es efímera: se va al final del turno.",
    gains,
    lightning: strike,
    lightningGain: "+3, +1/carta",
    names,
    notes,
    or: "o",
    rain: pour,
    signs,
    spark: createStar,
    spiralGain: "2 × precio",
    waveStraighten: liftWave,
    waveTilt: breakWave,
    withLocks,
  },
  state: {
    alreadyTilted: "Ya está girada.",
    cannotCloneButterfly: "No puedes clonar otra Mariposa.",
    chooseFree: "Elige una girada para enderezarla gratis.",
    chosen: "Elegida.",
    chosenToPay: "Elegida para pagar.",
    chosenToPayForItself: "Elegida para enderezar y para congelar.",
    frozenThroughTurn: (turn) =>
      `Congelada ${throughTurn(turn)}, salvo que Luna la descongele.`,
    frozenUpright: "No puedes girarla.",
    locked: "Con candado hasta fin de ronda, salvo que Luna lo quite.",
    lockedTilted: "No puedes enderezarla.",
    lockedUpright: "Puedes girarla, pero no enderezarla después.",
    mayJustTilt: "También puedes girarla sin aplicar el efecto.",
    named: (name, isUpright) => `${name}, ${isUpright ? "de pie" : "girada"}.`,
    orElse: "O bien:",
    unavailable: (reason) => `Opción no disponible. ${reason}.`,
    whenTilted: "Al girarla:",
  },
  obstacles: { explain: explainObstacle, nothingToAim },
  acts: {
    clickToChoose: "Clic para elegir",
    createStar: (gain) =>
      gain > 0 ? `Poner Estrella (+${gain})` : "Poner Estrella",
    justTilt: "Solo girar",
    payAndDraw: (price) => `Pagar ${price} y robar`,
    payAndStraightenWave: (price, gain) =>
      `Pagar ${price} y enderezar Ola (+${gain})`,
    removeAndDraw: (amount) => `Quitar y robar ${amount}`,
    straightenFree: "Enderezar gratis",
    tiltAndDraw: (amount, gain) => `Girar y robar ${amount} (+${gain})`,
    tiltAndMultiply: (multiplier) => `Girar: deja ×${multiplier} esperando`,
    tiltAndScore: (gain) => `Girar y sumar ${gain}`,
  },
  choosing: {
    aim: {
      Chilling: "Elige qué carta congelas.",
      Cloning: "Elige qué carta clonas.",
      Turning: "Elige otra de pie sin congelar.",
      Locking: "Elige a qué carta pones el candado.",
      Straightening: "Elige cuál enderezas.",
      Sweeping: "Elige qué otra girada quitas.",
    },
    startWith: (cardNames) => `Empieza por ${either(cardNames)}.`,
    startWithSome: (cardNames) => `Prueba con ${either(cardNames)}.`,
    confirmOrChange: "Confirma o cambia.",
    deals,
    freeze: (done, needed) =>
      `Elige cuáles: ${done} de ${needed}. Vale cualquiera.`,
    payWith: (done, needed) => `Elige con qué pagas: ${done} de ${needed}.`,
    straighten: (done, needed) => `Elige qué enderezas: ${done} de ${needed}.`,
  },
  arrival: {
    drawn: (name) => `Llega ${name}.`,
    emptyDeck: "No llega carta: no quedan cartas.",
    fullTable: "No llega carta: la mesa está llena.",
  },
  buttons: {
    cancel: "Cancelar selección",
    close: "Cerrar",
    endRound: "Terminar ronda",
    endTurn: "Terminar turno",
    newGame: "Otra partida",
    play: "A jugar",
    undo: "Deshacer jugada",
    undoRemoval: "Devolverla",
  },
  tallies: {
    onTable: (amount) => `${amount} en mesa`,
    allTilted: (amount) => `${amount} · todas +2`,
    accompanied: (amount, extra) => `${amount} de pie · +${extra}`,
    freed: (amount) =>
      plural(amount, { one: "1 liberada", other: `${amount} liberadas` }),
    thawed: (amount) =>
      plural(amount, {
        one: "1 descongelada",
        other: `${amount} descongeladas`,
      }),
    price: (price) => `precio ${price}`,
    froze: (amount) =>
      plural(amount, { one: "1 congelada", other: `${amount} congeladas` }),
    tiltedBefore: (amount) =>
      plural(amount, {
        one: "1 ya girada",
        other: `${amount} ya giradas`,
      }),
    stoodUp: (amount) =>
      plural(amount, { one: "1 enderezada", other: `${amount} enderezadas` }),
    stillTapped: "sigue girada",
    untapped: "se endereza",
    stillUpright: "sigue de pie",
    tilted,
    upright: (amount) => `${amount} de pie`,
  },
  scoreboard: {
    multiplying: (multiplier) => `El ×${multiplier} de Cereza está esperando.`,
    free: "Gratis",
    of: (goal) => `de ${goal}`,
    spoken: ({ goal, isFree, owned, price, round, turn }) =>
      `Ronda ${round} de ${Run.ROUNDS}. Llevas ${points(owned)}. Objetivo ${goal}. Turno ${turn} de ${Round.TURNS}. ${
        isFree ? "Enderezar una carta es gratis." : `Precio: ${price}.`
      }`,
    price: "Precio",
    turn: "Turno",
  },
  progress: {
    back: "Volver",
    copies: (amount, name) => `Quedan ${amount} copias de ${name}`,
    deck: (left) => (left === 0 ? "Mazo vacío" : `En el mazo: ${left}`),
    giveUp: "Rendirse",
    giveUpTitle: "¿Te rindes?",
    giveUpWarning: "Perderás esta partida y no podrás recuperarla.",
    goals: "Puntos que pide cada ronda",
    open: "Ronda y mazo",
    title: (round) => `Ronda ${round} de ${Run.ROUNDS}`,
  },
  help: {
    rules: (scope) => [
      `Supera ${Run.ROUNDS} rondas de ${Round.TURNS} turnos. Necesitas ${Run.goals[0]} puntos en la primera y 4 más en cada nueva ronda. Si al final de una ronda no llegas, pierdes.`,
      "Empiezas cada ronda con 3 cartas y 0 puntos. Activa las cartas que quieras en cualquier orden. Solo puedes girar cartas de pie. Termina el turno cuando quieras.",
      "Robar es poner la primera carta del mazo en la mesa. Desde el turno 2, roba una de pie si queda alguna y hay sitio. Después, si puedes, endereza una gratis.",
      ...(scope.canBring("Wind")
        ? [
            "Viento gira otra carta de pie sin activarla si puede. No puede girar una congelada. Suma 6 igualmente.",
          ]
        : []),
      ownScores(scope),
      fleeting(scope),
      "Antes de los dos puntos ves el coste. Después, el efecto.",
      ...(scope.scoresAtEnd
        ? [
            "Primero pagas, después se mueven las cartas y al final sumas. Lo que ganas en una jugada no sirve para pagarla.",
            "Las cartas que quitan Boca, Escoba y Pompa vuelven en la ronda siguiente.",
          ]
        : []),
      "El precio empieza en 1 cada turno. Sube 1 por cada carta que enderezas pagando y cada vez que pagas con Nube. Arco no paga ni lo sube. Enderezar dos al principio cuesta 1 + 2 = 3. Ya ves el total en la carta.",
      ice(scope),
      `Entre rondas hay una tienda. ${scope.canSkipCard ? "Puedes llevarte gratis una de tres cartas o seguir sin ninguna" : "Te llevas gratis una de tres cartas"}. Gastas los puntos que te han sobrado: ver otras tres cuesta ${Shop.RENEWAL_STEP}, y ${Shop.RENEWAL_STEP} más cada vez, pero en cada tienda vuelve a ${Shop.RENEWAL_STEP}; ${removal(scope)}. Lo que no gastas se pierde.`,
      "No puedes deshacer un robo, el fin de turno, ver otras tres ni el paso a la ronda siguiente.",
      "Puedes rendirte desde el menú «Ronda y mazo».",
      "Teclado: flechas o números del 1 al 9 para moverte, Esc para volver, Z para deshacer y T para terminar el turno.",
    ],
    signs: {
      ...signs,
      EndRound: "terminar ronda",
      EndTurn: "terminar turno",
      Progress: "ronda y mazo",
      Undo: "deshacer",
    },
    title: "Cómo se juega",
  },
  chooser: {
    add: (name) => `Añadir ${name}`,
    addTitle: "Añade una carta",
    beaten: (round, total) => `Ronda ${round} superada con ${points(total)}`,
    chooseCard: "Elige una carta",
    chooseOneToAdd: "Elige una carta para añadir",
    explain: Run.Obstructed.$match({
      AlreadyRemoved: () => "Solo una por tienda",
      NoCardsLeft: () => "No quedan más cartas",
      SmallestDeck: () => `Mínimo: ${cards(Run.SMALLEST_DECK)}`,
      TooDear: ({ missing }) =>
        `${plural(missing, { one: "Te falta", other: "Te faltan" })} ${missing}`,
    }),
    hold: "Mantén pulsada una carta para verla en grande.",
    money: (amount) => plural(amount, { one: "Te sobra", other: "Te sobran" }),
    next: ({ goal, round }) => `Ronda ${round} · ${points(goal)}`,
    offered: (kinds) => `Te ofrecen: ${Array.join(kinds, ", ")}.`,
    remove: (name) => `Quitar ${name}`,
    removeFor: (name, price) => `Quitar ${name} por ${points(price)}`,
    removed: (name) => `Has quitado ${name}`,
    removePaying: "Paga por quitar una",
    removeTitle: "O quita una del mazo",
    renew: "Otras tres",
    renewFor: (price) => `Ver otras tres cartas por ${points(price)}`,
    skip: "Seguir sin carta",
    smallestDeck: (size) => `Tu mazo debe tener al menos ${cards(size)}`,
    spokenMoney: (amount) =>
      `${plural(amount, { one: "Te sobra", other: "Te sobran" })} ${points(amount)}.`,
    takeTitle: "Llévate una carta",
  },
  ending: {
    beatAll: `Has superado las ${Run.ROUNDS} rondas. Tu mazo final:`,
    fellShort: (amount) =>
      `${plural(amount, { one: "Te ha faltado", other: "Te han faltado" })} ${points(amount)}. Tu mazo:`,
    gaveUp: (round) => `Te has rendido en la ronda ${round}`,
    gaveUpAfter: (round) => `Te has rendido tras superar la ronda ${round}`,
    lost: (round) => `Has perdido en la ronda ${round}`,
    short: (amount) =>
      `${plural(amount, { one: "Te falta", other: "Te faltan" })} ${points(amount)}.`,
    won: "¡Has ganado!",
    yourDeck: "Tu mazo:",
  },
  turnNumber: (turn) => `Turno ${turn}`,
  settings: {
    done: "Listo",
    effects: "Efectos",
    full: "Completo",
    motion: "Movimiento",
    mute: "Silenciar",
    muteChannel: { effects: "Silenciar efectos", music: "Silenciar música" },
    muted: "en silencio",
    music: "Música",
    reduced: "Reducido",
    system: (isReduced) =>
      `Según el sistema (${isReduced ? "reducido" : "completo"})`,
    title: "Sonido y movimiento",
    titleSilent: "Sonido y movimiento: todo en silencio",
    volume: (volume) => `${volume} %`,
  },
  tutorial: {
    best: (total) => [
      `${points(total)}, el máximo.`,
      "Flor suma 3 por las giradas y 2 más porque son todas. Termina el turno.",
    ],
    betterOrder: (total, best) => [
      `Llevas ${total}. Puedes llegar a ${best}.`,
      "Deshaz para probar otro orden o termina el turno.",
    ],
    done: "Tutorial completado",
    eye: ["¿Giras el Ojo o lo dejas de pie?", "Léelo antes de decidir."],
    farewell: `Empiezas la primera de ${Run.ROUNDS} rondas con el mazo inicial.`,
    farewellPaused: "Tu partida sigue donde la dejaste.",
    firstCard: [
      "La carta queda girada. Podrás usarla de nuevo cuando la endereces.",
      "Gira otra.",
    ],
    flameArrives: [
      "Ha llegado Llama. Elige qué carta enderezas gratis.",
      "Podrás volver a girarla.",
    ],
    goal: (goal) => [
      `Llega a ${points(goal)} en ${Round.TURNS} turnos.`,
      "Gira una carta para sumar.",
    ],
    lastTurn: ({ goal, short }) => [
      short > 0
        ? `Último turno. ${plural(short, { one: "Te falta", other: "Te faltan" })} ${points(short)}.`
        : `Último turno. Ya has llegado a ${goal}.`,
      `Acaba con al menos ${goal}. Cuenta los Ojos de pie.`,
    ],
    leave: "Empezar partida",
    leavePaused: "Volver a mi partida",
    order: [
      "¿Cuál conviene dejar para el final?",
      "Mira lo que hace cada una.",
    ],
    play: "Jugar el tutorial",
    priceResets: ["El precio vuelve a 1 al empezar cada turno."],
    priceRose: (price) => [
      `El precio sube a ${price}.`,
      "Puedes volver a girar las que enderezaste.",
    ],
    priceStays: ["No has enderezado ninguna carta.", "El precio sigue en 1."],
    readFlame: (canHover) => [
      "¿Qué hace Llama?",
      canHover
        ? "Pasa el puntero por la carta para leerla."
        : "Tócala para leerla.",
    ],
    retry: "Probar otra vez",
    skip: "Saltar tutorial",
  },
  page: {
    description:
      "Juego de cartas para una persona. Gira tus cartas, encadena sus efectos y supera ocho rondas.",
    failure:
      "No se ha podido abrir Girazo. Comprueba que WebGL esté disponible en tu navegador.",
    play: "Jugada",
    table: "Mesa",
  },
};
