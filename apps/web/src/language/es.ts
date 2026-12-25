import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Option } from "effect";

import type { Glyph } from "../art/drawings.ts";
import { line, sign } from "../art/piece.ts";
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

const upright = (amount: number) =>
  plural(amount, {
    one: `${amount} enderezada`,
    other: `${amount} enderezadas`,
  });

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

const masculine: readonly Card.Kind[] = [
  "Arch",
  "Eye",
  "Igloo",
  "Lantern",
  "Lightning",
  "Spring",
  "Sun",
  "Trident",
  "Wind",
  "Yoyo",
];

const isMasculine = (kind: Card.Kind) => Array.contains(masculine, kind);

const tapped = (kind: Card.Kind) => (isMasculine(kind) ? "girado" : "girada");

const untapped = (kind: Card.Kind) =>
  isMasculine(kind) ? "enderezado" : "enderezada";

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
  Wind: [line`Acaba girado +1`],
  Spring: [line`Al ${sign("Straighten")} +4`],
  Spider: [],
  Spiral: [line`máx. 8`],
  Star: [line`puntos`],
  Sun: [line`por carta en mesa`],
  Wave: [],
  Broom: [line`otra girada`],
  Bubble: [line`descarta esta`],
  Heron: [line`Acaba ${sign("Upright")} con otra`, line`+5, y +1 por otra`],
  Key: [line`+2 puntos`, line`+5 si pagas 3 o más`],
  Scales: [line`+7 a precio 2`],
  Spark: [line`+2 si no había ${sign("Ephemeral")}`],
  Top: [
    line`Al ${sign("Straighten")} +2 por`,
    line`cada ${sign("Upright")}, máx. 6`,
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

/** Up to the colon, on the cards that pay with more than their own tap. */
const costs: Partial<Record<Card.Kind, string>> = {
  Bubble: "Gira y descarta Pompa:",
};

/**
 * What the cards with nothing to choose do on being tapped. Alone, Spider
 * and Wind have nothing to choose either.
 */
const effects: Partial<Record<Card.Kind, string>> = {
  Bell: "suma 3 puntos.",
  Bubble: "roba 2 cartas enderezadas.",
  Cherry: "dobla la próxima jugada que sume puntos este turno.",
  Cloud: "suma 1 punto.",
  Eye: "suma 2 puntos.",
  Flower:
    "suma 1 punto por cada carta girada, contando Flor. Si todas están giradas, suma 2 más.",
  Heron: "suma 4 puntos.",
  Igloo: "suma 3 puntos.",
  Lantern: "suma 4 puntos.",
  Lightning:
    "suma 3 puntos, y 1 más por cada carta que ya hayas girado este turno.",
  Moon: "descongela todas las cartas. Suma 2 puntos, y 2 más por cada una que descongeles.",
  Mountain: "suma 1 punto, y 2 más por cada otra carta enderezada.",
  Rain: "roba 2 cartas giradas y suma 1 punto.",
  Scales: "suma 3 puntos, o 7 si el precio es 2.",
  Spark:
    "suma 2 puntos si no hay cartas efímeras. Luego crea una Estrella efímera.",
  Spider: "suma 6 puntos.",
  Spiral: "suma el doble del precio, hasta 8 puntos.",
  Spring: "suma 2 puntos.",
  Star: "suma 3 puntos.",
  Sun: "suma 1 punto por cada carta de la mesa.",
  Top: "suma 2 puntos.",
  Trident: "suma 3 puntos.",
  Wave: "suma 2 puntos.",
  Wind: "suma 6 puntos.",
  Yoyo: "suma 2 puntos.",
};

/** What a card does at another time, in one sentence. */
const notes: Partial<Record<Card.Kind, string>> = {
  Bell: "Cada vez que enderezas otra carta, suma 1.",
  Bubble: "Se descartan al final del turno.",
  Cherry: "Si acaba un turno girada, suma 2.",
  Eye: "Si acaba un turno enderezado, suma 3.",
  Heron:
    "Si acaba un turno enderezada con otras cartas enderezadas, suma 5 puntos, y 1 más por cada una.",
  Igloo: "Cada vez que congelas otra carta, suma 4.",
  Key: "Si pagas 3 o más, suma 5.",
  Lantern: "Mientras está enderezado, suma 1 cada vez que giras otra carta.",
  Spring: "Al enderezarse, suma 4.",
  Top: "Al enderezarse, suma 2 por cada carta enderezada, contando Peonza, hasta 6.",
  Trident: "Si acaba un turno girado y el precio es 3, suma 5.",
  Wind: "Si acaba un turno girado, suma 1.",
  Yoyo: "Cuando enderezas otra carta, Yoyó también se endereza.",
};

/** What changes in the games where Top did not count itself. */
const beforeTopItself: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Top: {
    caption: [
      line`Al ${sign("Straighten")} +2 por`,
      line`otra ${sign("Upright")}, máx. 6`,
    ],
    note: "Al enderezarse, suma 2 por cada otra carta que esté enderezada, hasta 6.",
  },
};

/**
 * What changes in the games where Cherry did not double what untapping scores
 * and Heron added nothing for company.
 */
const beforeReturns: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Cherry: {
    effect: "dobla lo próximo que sumes al usar una carta este turno.",
  },
  Heron: {
    caption: [
      line`Acaba ${sign("Upright")}`,
      line`+1 por otra ${sign("Upright")}`,
    ],
    note: "Si acaba un turno enderezada, suma 1 punto por cada otra carta enderezada.",
  },
};

/**
 * What changes on the cards of the games dealt while there were locks, which
 * keep their rules until they end.
 */
const withLocks: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Lightning: {
    caption: [line`congela esta`],
    cost: "Gira y congela Rayo:",
    effect: "suma 7 puntos.",
  },
  Moon: {
    caption: [line`Las libera`],
    effect:
      "quita todos los hielos y candados. Suma 2 puntos, y 2 más por cada carta que liberes.",
  },
  Spider: {
    caption: [line`hasta fin de ronda`],
  },
};

const signs: Record<Glyph, string> = {
  Freeze: "congelar",
  Clone: "copiar",
  Ephemeral: "efímera",
  Lock: "candado hasta fin de ronda",
  Pile: "carta en el mazo",
  Place: "robar",
  PlaceTurned: "robar girada",
  Purse: "puntos",
  Remove: "descartar",
  Straighten: "enderezar",
  Turn: "girar",
  Upright: "enderezada",
};

const tapping = ({ name }: Offer, payment: string) =>
  `Gira ${name} y ${payment}:`;

const tap = (name: string) => `Gira ${name}:`;

const straighten = (amount: number) => `endereza ${otherCards(amount)}.`;

/** Key scores for it; Flame does not. */
const straightenFor = ({ amount, prize }: Offer) =>
  prize > 0
    ? `endereza ${otherCards(amount)} y suma ${points(prize)}.`
    : straighten(amount);

const choices: Record<Activation.Means, (offer: Offer) => Wording> = {
  Freezing: (offer) => ({
    cost: tapping(offer, `congela ${cards(offer.total)}`),
    effect: straighten(offer.amount),
  }),
  Chilling: ({ name }) => ({
    cost: tap(name),
    effect: "congela otra carta y suma 6 puntos.",
  }),
  Cloning: ({ name }) => ({
    cost: tap(name),
    effect: "haz una copia efímera enderezada de otra carta.",
  }),
  Turning: ({ name }) => ({
    cost: tap(name),
    effect: "gira otra carta sin activarla y suma 6 puntos.",
  }),
  Locking: ({ name }) => ({
    cost: tap(name),
    effect: "pon candado a otra carta hasta fin de ronda y suma 6 puntos.",
  }),
  Points: (offer) => ({
    cost: tapping(offer, `paga ${points(offer.total)}`),
    effect: straightenFor(offer),
  }),
  Removing: (offer) => ({
    cost: tapping(offer, `descarta ${cards(offer.total)}`),
    effect: "endereza otra y suma 4 puntos.",
  }),
  Straightening: ({ name }) => ({
    cost: tap(name),
    effect: "endereza otra carta gratis.",
  }),
  Sweeping: ({ name }) => ({
    cost: `Gira ${name} y descarta otra carta girada:`,
    effect: "suma 7 puntos.",
  }),
};

const drawOne = (price: number): Wording => ({
  cost: `Paga ${points(price)}:`,
  effect: "roba una carta enderezada.",
});

const liftWave = (price: number): Wording => ({
  cost: `Paga ${points(price)}:`,
  effect: "endereza Ola y suma 1.",
});

const explainObstacle = Activation.Obstructed.$match({
  FewInPile: ({ found, needed }) =>
    found === 0
      ? "No quedan cartas en el mazo"
      : `${plural(found, { one: "Queda", other: "Quedan" })} ${cards(found)} en el mazo. Necesitas ${needed}`,
  FewPoints: ({ needed, points: owned }) =>
    `Tienes ${points(owned)}. Necesitas ${needed}`,
  FewRemovable: ({ amount, missing, total }) =>
    `Descartas ${total} y enderezas ${others(amount)}. Contando Boca, ${plural(missing, { one: "te falta", other: "te faltan" })} ${cards(missing)}`,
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
  Cloning: "No hay cartas que puedas copiar",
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
    confirm: "Copiar",
    cost: "La copia llega enderezada y dura este turno.",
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
    confirm: `Descartar ${total} y enderezar ${amount}`,
    cost: `Descartas ${cards(total)}. No ${plural(total, { one: "vuelve", other: "vuelven" })} en esta ronda.`,
  }),
  Straightening: () => ({
    confirm: "Enderezar",
    cost: "Gratis: el precio no sube.",
  }),
  Sweeping: () => ({
    confirm: "Descartar y sumar",
    cost: "La descartas. No vuelve en esta ronda.",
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
    "las copias de Mariposa",
    ...(canBring("Spark") ? ["la Estrella de Chispa"] : []),
    ...(canBring("Bubble") ? ["las que roba Pompa"] : []),
  ]);

  return `Las cartas efímeras se descartan al final del turno, después de sumar: ${cardsThatLeave}. Mientras están, ocupan sitio.`;
};

const ice = ({ hasLocks }: HelpScope) =>
  hasLocks
    ? "Una carta congelada no se gira ni se endereza hasta que acabe el turno siguiente. Una con candado no se endereza en toda la ronda, pero si ya está enderezada aún se puede girar. Puede llevar las dos cosas: mientras dure el hielo, tampoco se gira. Luna quita hielos y candados."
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
    beforeTopItself,
    captions,
    cherryGain: "próxima ×2",
    choices,
    cloudDraw: drawOne,
    costs,
    effects,
    ephemeral: "Esta carta es efímera: se descarta al final del turno.",
    lightningGain: "+3, +1/carta",
    names,
    notes,
    or: "o",
    orElse: "O bien:",
    signs,
    spiralGain: "2 × precio",
    tap,
    waveStraighten: liftWave,
    withLocks,
  },
  state: {
    alreadyTilted: "Ya está girada.",
    cannotCloneButterfly: "No puedes copiar otra Mariposa.",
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
    named: (kind, isUpright) =>
      `${names[kind]}, ${isUpright ? untapped(kind) : tapped(kind)}.`,
    unavailable: (reason) => `Opción no disponible. ${reason}.`,
  },
  obstacles: { explain: explainObstacle, nothingToAim },
  acts: {
    clickToChoose: "Clic para elegir",
    createStar: (gain) =>
      gain > 0 ? `Crear Estrella (+${gain})` : "Crear Estrella",
    justTilt: "Solo girar",
    payAndDraw: (price) => `Pagar ${price} y robar`,
    payAndStraightenWave: (price, gain) =>
      `Pagar ${price} y enderezar Ola (+${gain})`,
    removeAndDraw: (amount) => `Descartar y robar ${amount}`,
    straightenFree: "Enderezar gratis",
    tiltAndDraw: (amount, gain) => `Girar y robar ${amount} (+${gain})`,
    tiltAndMultiply: (multiplier) => `Girar: deja ×${multiplier} esperando`,
    tiltAndScore: (gain) => `Girar y sumar ${gain}`,
  },
  choosing: {
    aim: {
      Chilling: "Elige qué carta congelas.",
      Cloning: "Elige qué carta copias.",
      Turning: "Elige otra enderezada sin congelar.",
      Locking: "Elige a qué carta pones el candado.",
      Straightening: "Elige cuál enderezas.",
      Sweeping: "Elige qué otra girada descartas.",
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
    accompanied: (amount, extra) => `${upright(amount)} · +${extra}`,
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
      plural(amount, {
        one: "1 recién enderezada",
        other: `${amount} recién enderezadas`,
      }),
    stillTapped: (kind) => `sigue ${tapped(kind)}`,
    untapped: "se endereza",
    stillUpright: (kind) => `sigue ${untapped(kind)}`,
    tilted,
    upright,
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
      "Empiezas cada ronda con 3 cartas y 0 puntos. Casi todas las cartas llegan enderezadas, es decir, sin girar. Gira las que quieras, en cualquier orden, para activarlas. Termina el turno cuando quieras.",
      "Robar es poner la primera carta del mazo en la mesa. Desde el turno 2, robas una carta enderezada, si queda alguna y hay sitio. Después, si puedes, endereza gratis una girada.",
      ...(scope.canBring("Wind")
        ? [
            "Viento gira otra carta enderezada sin activarla, si puede. No puede girar una congelada. Suma 6 igualmente.",
          ]
        : []),
      ownScores(scope),
      fleeting(scope),
      "Antes de los dos puntos ves el coste. Después, el efecto.",
      ...(scope.scoresAtEnd
        ? [
            "Primero pagas, después se mueven las cartas y al final sumas. Lo que ganas en una jugada no sirve para pagarla.",
            "Las cartas de tu mazo que descartan Boca, Escoba y Pompa vuelven en la ronda siguiente.",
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
    eye: ["¿Giras el Ojo o lo dejas enderezado?", "Léelo antes de decidir."],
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
      `Acaba con al menos ${goal}. Cuenta los Ojos enderezados.`,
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
