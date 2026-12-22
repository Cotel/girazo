import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Option } from "effect";

export const names: Record<Card.Kind, string> = {
  Arch: "Arco",
  Eye: "Ojo",
  Flower: "Flor",
  GreenArrows: "Semilla",
  RedArrows: "Llama",
  Star: "Estrella",
};

const amountOf = (amount: number, one: string, many: string) =>
  `${amount} ${amount === 1 ? one : many}`;

export const points = (amount: number) => amountOf(amount, "punto", "puntos");

export const cards = (amount: number) => amountOf(amount, "carta", "cartas");

export const missing = (amount: number) =>
  `${amount === 1 ? "Te falta" : "Te faltan"} ${points(amount)}.`;

export const blockedRule = `Una carta bloqueada no se endereza hasta que acabe el turno siguiente. Cada una que bloquees en el turno ${Round.TURNS} resta 2 al final.`;

export const howToPlay = [
  `Gira cartas enderezadas para sumar. Tienes ${Round.TURNS} turnos para llegar a ${Round.GOAL} puntos.`,
  "Las giradas se quedan giradas. En cada turno nuevo llega una carta y enderezas otra gratis.",
  "En cada carta, lo de antes de los dos puntos es lo que pagas. Lo de después, lo que hace.",
  "La primera carta que enderezas en el turno cuesta 1, la segunda 2 y la tercera 3. Cada carta enseña ya la suma.",
  blockedRule,
];

/** Por qué una opción está tachada. */
export const obstacle = Activation.Obstructed.$match({
  FewPayers: ({ found, needed }) =>
    `Hay ${found} de pie para pagar y hacen falta ${needed}`,
  FewPoints: ({ points: owned, total }) =>
    `Tienes ${points(owned)} y cuesta ${total}`,
  FewTargets: ({ found }) =>
    found === 0
      ? "No hay otra girada que enderezar"
      : `Solo hay ${cards(found)} que enderezar`,
  FewTurned: ({ found, needed }) =>
    `Hacen falta ${needed} giradas y habría ${found}`,
  NeverFits: ({ amount, total }) =>
    `No caben ${amountOf(total, "bloqueo", "bloqueos")} y ${amountOf(amount, "objetivo", "objetivos")}`,
});

/** Cómo está la carta, cuando no se puede usar ahora. */
export const standing = (round: Round.Round, card: Card.Card) => {
  if (Card.isBlocked(card, round.turn)) {
    const through = Option.getOrElse(
      card.maybeBlockedThrough,
      () => round.turn
    );

    return through > Round.TURNS
      ? "Bloqueada hasta el final: resta 2."
      : `Bloqueada hasta el fin del turno ${through}.`;
  }

  if (!card.upright) {
    return "Ya está girada.";
  }

  return Round.PhaseSchema.guards.ChoosingFree(round.phase)
    ? "Antes endereza una girada gratis."
    : "";
};
