import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option, pipe } from "effect";

import * as Selection from "./selection.ts";
import type { Lesson } from "./tutorial.ts";

export const names: Record<Card.Kind, string> = {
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
  Spider: "Araña",
  Spiral: "Espiral",
  Star: "Estrella",
  Sun: "Sol",
  Wave: "Ola",
};

const amountOf = (amount: number, one: string, many: string) =>
  `${amount} ${amount === 1 ? one : many}`;

export const points = (amount: number) => amountOf(amount, "punto", "puntos");

export const cards = (amount: number) => amountOf(amount, "carta", "cartas");

export const missing = (amount: number) =>
  `${amount === 1 ? "Te falta" : "Te faltan"} ${points(amount)}.`;

const frozenRule = `Una carta congelada no se endereza hasta que acabe el turno siguiente. Con Araña, hasta el final de la ronda. Cada una que congeles en el turno ${Round.TURNS} resta ${Round.FROZEN_PENALTY} al final.`;

/** Solo en el último turno, y antes de que tenga remedio. */
export const freezeWarning = `Turno ${Round.TURNS}: cada carta que congeles resta ${Round.FROZEN_PENALTY} al final.`;

export const freezeCost = (amount: number) =>
  `${amount === 1 ? "Restará" : "Restarán"} ${amount * Round.FROZEN_PENALTY} al final.`;

export const howToPlay = [
  `Supera ${Run.ROUNDS} rondas de ${Round.TURNS} turnos. Necesitas ${Run.goals[0]} puntos en la primera y 4 más en cada nueva ronda. Si al final de una ronda no llegas, pierdes.`,
  "Empiezas cada ronda con 3 cartas y 0 puntos. Activa las cartas que quieras en cualquier orden. Solo puedes girar cartas de pie. Termina el turno cuando quieras.",
  "Robar es poner la primera carta del mazo en la mesa. Desde el turno 2, roba una de pie si queda alguna y hay sitio. Después, si puedes, endereza una gratis.",
  "Antes de los dos puntos ves el coste. Después, el efecto. Girar para pagar no activa la carta.",
  "El precio empieza en 1 cada turno. Sube 1 por cada carta que enderezas pagando y por cada uso de Nube. Enderezar dos al principio cuesta 1 + 2 = 3. Ya ves el total en la carta.",
  frozenRule,
  "Entre rondas, añade una carta al mazo o quita una. Con 6, debes añadir.",
  "No puedes deshacer un robo, el fin de turno ni la elección entre rondas.",
  "Teclado: flechas o números del 1 al 9 para moverte, Esc para volver, Z para deshacer y T para terminar el turno.",
];

export const leaveTutorial = ({ maybePaused }: Lesson) =>
  Option.isSome(maybePaused) ? "Volver a mi partida" : "Empezar partida";

export const farewell = ({ maybePaused }: Lesson) =>
  Option.isSome(maybePaused)
    ? "Tu partida sigue donde la dejaste."
    : `Empiezas la primera de ${Run.ROUNDS} rondas con el mazo inicial.`;

const nothingToAim: Record<Card.Aim, string> = {
  Cloning: "No hay cartas que puedas clonar",
  FreezingForRound: "No puedes congelar otra carta",
};

const explain = Activation.Obstructed.$match({
  FewInPile: ({ found, needed }) =>
    found === 0
      ? "No quedan cartas en el mazo"
      : `${found === 1 ? "Queda" : "Quedan"} ${cards(found)} en el mazo. Necesitas ${needed}`,
  FewPayers: ({ found, needed }) =>
    `Puedes girar ${cards(found)} para pagar. Necesitas ${needed}`,
  FewPoints: ({ points: owned, total }) =>
    `Tienes ${points(owned)}. Necesitas ${total}`,
  FewRemovable: ({ found, needed }) =>
    `Puedes quitar ${cards(found)}. Necesitas ${needed}`,
  FewSpaces: ({ found, needed }) =>
    found === 0
      ? "La mesa está llena"
      : `Hay ${amountOf(found, "hueco", "huecos")}. Necesitas ${needed}`,
  FewTargets: ({ found }) =>
    found === 0
      ? "No puedes enderezar otra carta"
      : `Solo puedes enderezar ${cards(found)}`,
  FewTurned: ({ found, needed }) =>
    `Al girar Semilla habrá ${found} giradas disponibles. Necesitas ${needed}`,
  NeverFits: ({ amount, total }) =>
    `No hay sitio para congelar ${cards(total)} y enderezar ${amount}`,
});

/** Por qué una opción está tachada. */
export const obstacle = (kind: Card.Kind, reason: Activation.Obstacle) =>
  pipe(
    Card.aim(kind),
    Option.filter(() => Activation.Obstructed.$is("FewTargets")(reason)),
    Option.match({
      onNone: () => explain(reason),
      onSome: (aim) => nothingToAim[aim],
    })
  );

/** How long the ice lasts, which the flake only tells by its color. */
const thaw = (card: Card.Card) =>
  pipe(
    card.maybeFreeze,
    Option.filter(({ through }) => through <= Round.TURNS),
    Option.match({
      onNone: () => "hasta el final de la ronda",
      onSome: ({ through }) => `hasta el final del turno ${through}`,
    })
  );

export const frozenUntil = (card: Card.Card) =>
  Card.wasFrozenIn(card, Round.TURNS) && !card.isClone
    ? `Congelada en el turno ${Round.TURNS}: resta ${Round.FROZEN_PENALTY} al final.`
    : `Congelada ${thaw(card)}.`;

/** Cómo está la carta, cuando no se puede usar ahora. */
export const standing = (round: Round.Round, card: Card.Card) => {
  if (Card.isFrozen(card, round.turn)) {
    return frozenUntil(card);
  }

  if (!card.upright) {
    return "Ya está girada.";
  }

  return Round.PhaseSchema.guards.ChoosingFree(round.phase)
    ? "Elige una girada para enderezarla gratis."
    : "";
};

export const explainCloning = (
  round: Round.Round,
  card: Card.Card,
  attention: Selection.Attention
) => {
  if (card.kind !== "Butterfly") {
    return false;
  }

  if (Selection.isAttending.Consulting(attention)) {
    return (
      attention.card === card.id &&
      Array.some(
        round.table,
        (other) => other.id !== card.id && other.kind === "Butterfly"
      )
    );
  }

  return (
    Selection.isAttending.Choosing(attention) &&
    attention.plan.source !== card.id &&
    Array.some(
      round.table,
      (other) =>
        other.id === attention.plan.source && other.kind === "Butterfly"
    )
  );
};

export const cannotCloneButterfly = "No puedes clonar otra Mariposa.";

export const doubling = "Doble pendiente para la próxima suma de este turno.";

/** The scoreboard, read aloud: its bare numbers mean nothing unseen. */
export const scoreboard = (run: Run.Run) => {
  const { isDoubling, phase, points: owned, price, turn } = run.round;

  const cost = Round.PhaseSchema.guards.ChoosingFree(phase)
    ? "Enderezar una carta es gratis."
    : `Enderezar cuesta ${points(price)}.`;

  const line = `Ronda ${run.number} de ${Run.ROUNDS}. Llevas ${points(owned)}. Objetivo ${Run.goalOf(run)}. Turno ${turn} de ${Round.TURNS}. ${cost}`;

  return isDoubling ? `${line} ${doubling}` : line;
};

export const clone = "Este clon se va al final del turno.";
