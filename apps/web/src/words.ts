import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";

export const names: Record<Card.Kind, string> = {
  Arch: "Arco",
  Eye: "Ojo",
  Flower: "Flor",
  GreenArrows: "Flechas verdes",
  RedArrows: "Flechas rojas",
  Star: "Estrella",
};

export const effects: Record<Card.Kind, string> = {
  Arch: "Endereza otra. Pagas girando cartas de pie, sin usar su efecto.",
  Eye: "+2 al girarla. Si acaba el turno de pie, +3.",
  Flower: "+1 por cada carta girada en la mesa, contando esta.",
  GreenArrows: "Endereza hasta 2 cartas. Pagas bloqueando giradas.",
  RedArrows: "Endereza hasta 2 cartas. Pagas con puntos.",
  Star: "+3 puntos.",
};

export const blockedRule = `Bloqueada: no se endereza hasta que acabe el turno siguiente. Cada una que bloquees en el turno ${Round.TURNS} resta 2 al final.`;

export const howToPlay = [
  `Toca una carta de pie para girarla y usar su efecto. Tienes ${Round.TURNS} turnos para llegar a ${Round.GOAL} puntos.`,
  "Las giradas se quedan giradas. En cada turno nuevo llega una carta y enderezas otra gratis.",
  "Las cartas de flechas y el arco enderezan más: la primera del turno cuesta 1, la segunda 2, la tercera 3.",
];

export const points = (amount: number) =>
  amount === 1 ? "1 punto" : `${amount} puntos`;

export const cards = (amount: number) =>
  amount === 1 ? "1 carta" : `${amount} cartas`;
