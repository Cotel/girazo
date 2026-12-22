import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Option, pipe } from "effect";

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

const frozenRule = `Una carta congelada no se endereza hasta que acabe el turno siguiente. Cada una que congeles en el turno ${Round.TURNS} resta ${Round.FROZEN_PENALTY} al final.`;

/** Solo en el último turno, y antes de que tenga remedio. */
export const freezeWarning = `Turno ${Round.TURNS}: cada carta que congeles resta ${Round.FROZEN_PENALTY} al final.`;

export const freezeCost = (amount: number) =>
  `${amount === 1 ? "Restará" : "Restarán"} ${amount * Round.FROZEN_PENALTY} al final.`;

export const howToPlay = [
  `Son ${Run.ROUNDS} rondas de ${Round.TURNS} turnos. La primera pide ${Run.goals[0]} puntos y cada una pide 4 más. Si no llegas, pierdes.`,
  "Gira cartas de pie para sumar. En cada turno nuevo llega una carta y enderezas otra gratis.",
  "En cada carta, lo de antes de los dos puntos es lo que pagas. Lo de después, lo que hace.",
  "La primera vez que pagas en el turno cuesta 1, la segunda 2 y la tercera 3. Cada carta enseña ya la suma.",
  frozenRule,
  "Entre rondas añades una carta a tu mazo o quitas una.",
];

export const leaveTutorial = ({ maybePaused }: Lesson) =>
  Option.isSome(maybePaused) ? "Volver a mi partida" : "Empezar partida";

export const farewell = ({ maybePaused }: Lesson) =>
  Option.isSome(maybePaused)
    ? "Tu partida sigue donde la dejaste."
    : `La partida son ${Run.ROUNDS} rondas y cada una pide más. Empiezas en la primera, con el mazo inicial.`;

const nothingToAim: Record<Card.Aim, string> = {
  Cloning: "No hay otra carta que clonar",
  FreezingForRound: "No hay otra girada que congelar",
};

const explain = Activation.Obstructed.$match({
  FewInPile: ({ found, needed }) =>
    found === 0
      ? "No quedan cartas en el mazo"
      : `Quedan ${cards(found)} en el mazo y hacen falta ${needed}`,
  FewPayers: ({ found, needed }) =>
    `Hay ${found} de pie para pagar y hacen falta ${needed}`,
  FewPoints: ({ points: owned, total }) =>
    `Tienes ${points(owned)} y cuesta ${total}`,
  FewRemovable: ({ found, needed }) =>
    `Puedes quitar ${found} y hacen falta ${needed}`,
  FewSpaces: ({ found, needed }) =>
    found === 0
      ? "La mesa está llena"
      : `Hay ${amountOf(found, "hueco", "huecos")} en la mesa y hacen falta ${needed}`,
  FewTargets: ({ found }) =>
    found === 0
      ? "No hay otra girada que enderezar"
      : `Solo hay ${cards(found)} que enderezar`,
  FewTurned: ({ found, needed }) =>
    `Hacen falta ${needed} giradas y habría ${found}`,
  NeverFits: ({ amount, total }) =>
    `No caben ${amountOf(total, "congelada", "congeladas")} y ${amountOf(amount, "objetivo", "objetivos")}`,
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
export const thaw = (card: Card.Card) =>
  pipe(
    card.maybeFreeze,
    Option.filter(({ through }) => through <= Round.TURNS),
    Option.match({
      onNone: () => "hasta el final de la ronda",
      onSome: ({ through }) => `hasta el final del turno ${through}`,
    })
  );

const frozenUntil = (card: Card.Card) =>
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
    ? "Antes endereza una girada gratis."
    : "";
};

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

export const clone = "Es un clon: se va al acabar el turno.";
