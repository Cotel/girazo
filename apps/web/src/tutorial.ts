import * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option, pipe } from "effect";

import * as Selection from "./selection.ts";
import * as Session from "./session.ts";
import * as Words from "./words.ts";

/**
 * Con esta semilla salen Estrella, Flor y Estrella; después llegan Llama, Ojo y
 * Ojo. Los pasos cuentan con ese reparto: `tutorial.test.ts` lo comprueba.
 */
const SEED = 3238;

/** Lo más que dan las tres primeras cartas, con la Flor al final. */
const BEST_OPENING = 9;

export interface Lesson {
  /** Ya giró las tres primeras: puede comparar con otro orden. */
  readonly hasTriedOrder: boolean;
  /** La partida que espera a que acabe el tutorial. */
  readonly maybePaused: Option.Option<Session.Session>;
}

/** La parte del marcador de la que se habla. */
export type Spot = "Goal" | "Price";

export interface Advice {
  readonly lines: readonly string[];
  readonly maybeCard: Option.Option<Card.Kind>;
  readonly maybeSpot: Option.Option<Spot>;
}

export interface Scene {
  readonly attention: Selection.Attention;
  readonly canHover: boolean;
  readonly lesson: Lesson;
  readonly session: Session.Session;
}

interface Facts {
  readonly canHover: boolean;
  readonly goal: number;
  readonly hasTriedOrder: boolean;
  readonly isReading: (kind: Card.Kind) => boolean;
  readonly isStanding: (kind: Card.Kind) => boolean;
  /** Lo jugado este turno, sin contar la carta gratis. */
  readonly moves: readonly Move.Move[];
  readonly round: Round.Round;
}

interface Step {
  readonly isDue: (facts: Facts) => boolean;
  readonly say: (facts: Facts) => Advice;
}

const advice = (
  lines: readonly string[],
  about: { readonly card?: Card.Kind; readonly spot?: Spot } = {}
): Advice => ({
  lines,
  maybeCard: Option.fromUndefinedOr(about.card),
  maybeSpot: Option.fromUndefinedOr(about.spot),
});

const turned = ({ round }: Facts) => Card.countTurned(round.table);

const isAllTurned = (round: Round.Round) =>
  Card.countTurned(round.table) === round.table.length;

const isPlaying = ({ round }: Facts, turn: number) =>
  round.turn === turn && Round.PhaseSchema.guards.Playing(round.phase);

const hasJustStraightened = ({ moves }: Facts) =>
  Option.exists(
    Array.last(moves),
    Move.MoveSchema.isAnyOf(["StopStraightening", "Straighten"])
  );

/**
 * Lo que se dice en cada momento: habla el primer paso al que le toca. Ninguno
 * obliga a nada, y si no le toca a ninguno habla la mesa, como siempre.
 */
const steps: readonly Step[] = [
  {
    isDue: (facts) =>
      isPlaying(facts, 1) && !facts.hasTriedOrder && turned(facts) === 0,
    say: ({ goal }) =>
      advice(
        [
          `Llega a ${goal} puntos en ${Round.TURNS} turnos.`,
          "Gira una carta para sumar.",
        ],
        { spot: "Goal" }
      ),
  },
  {
    isDue: (facts) => isPlaying(facts, 1) && !facts.hasTriedOrder,
    say: () =>
      advice(["Suma, pero ya no la tienes: girada no sirve.", "Gira otra."]),
  },
  {
    isDue: (facts) => isPlaying(facts, 1) && !isAllTurned(facts.round),
    say: () =>
      advice([
        "¿Cuál conviene dejar para el final?",
        "Mira lo que hace cada una.",
      ]),
  },
  {
    isDue: (facts) => isPlaying(facts, 1) && facts.round.points < BEST_OPENING,
    say: ({ round }) =>
      advice([
        `Llevas ${round.points}. En otro orden sumabas ${BEST_OPENING}.`,
        "Deshaz y búscalo, o termina el turno.",
      ]),
  },
  {
    isDue: (facts) => isPlaying(facts, 1),
    say: ({ round }) =>
      advice(
        [
          `${round.points} puntos: el mejor orden.`,
          "La Flor cuenta las giradas. Termina el turno.",
        ],
        { card: "Flower" }
      ),
  },
  {
    isDue: ({ round }) =>
      round.turn === 2 && Round.PhaseSchema.guards.ChoosingFree(round.phase),
    say: () =>
      advice(
        [
          "Cada turno llega una carta y enderezas otra gratis.",
          "Elige cuál enderezas.",
        ],
        { card: "RedArrows" }
      ),
  },
  {
    isDue: (facts) => isPlaying(facts, 2) && facts.isReading("RedArrows"),
    say: () =>
      advice(
        [
          "La primera que enderezas cuesta 1. La segunda, 2.",
          "Las dos juntas, 3.",
        ],
        { spot: "Price" }
      ),
  },
  {
    isDue: (facts) => isPlaying(facts, 2) && facts.isStanding("RedArrows"),
    say: ({ canHover }) =>
      advice(
        [
          "¿Qué hace la carta nueva?",
          canHover
            ? "Pasa por encima para leerla. Así con todas."
            : "Tócala para leerla. Así con todas.",
        ],
        { card: "RedArrows" }
      ),
  },
  {
    isDue: (facts) => isPlaying(facts, 2) && hasJustStraightened(facts),
    say: ({ round }) =>
      advice(
        [
          `Enderezar otra costaría ya ${round.price}.`,
          "Las que has enderezado se pueden volver a girar.",
        ],
        { spot: "Price" }
      ),
  },
  {
    isDue: (facts) =>
      isPlaying(facts, 3) && Array.isReadonlyArrayEmpty(facts.moves),
    say: () =>
      advice(
        [
          "Enderezar vuelve a costar 1.",
          "Sube con cada carta y baja en cada turno.",
        ],
        { spot: "Price" }
      ),
  },
  {
    isDue: (facts) => isPlaying(facts, 3) && facts.isStanding("Eye"),
    say: () =>
      advice(["¿Giras el Ojo o lo dejas de pie?", "Léelo antes de decidir."], {
        card: "Eye",
      }),
  },
  {
    isDue: (facts) =>
      isPlaying(facts, Round.TURNS) && Array.isReadonlyArrayEmpty(facts.moves),
    say: ({ goal, round }) =>
      advice(
        [
          round.points < goal
            ? `Último turno. ${Words.missing(goal - round.points)}`
            : `Último turno, y ya tienes los ${goal}.`,
          `Quien acaba la ronda con menos de ${goal}, pierde.`,
        ],
        { spot: "Goal" }
      ),
  },
];

const movesThisTurn = ({ game: { moves } }: Session.Session) => {
  const turnStart = Option.match(
    Array.findLastIndex(moves, Move.MoveSchema.guards.EndTurn),
    { onNone: () => 0, onSome: (index) => index + 1 }
  );

  return Array.filter(
    Array.drop(moves, turnStart),
    (move) => !Move.MoveSchema.guards.StraightenFree(move)
  );
};

const factsOf = ({ attention, canHover, lesson, session }: Scene): Facts => {
  const { round } = session.run;

  return {
    canHover,
    goal: Run.goalOf(session.run),
    hasTriedOrder: lesson.hasTriedOrder,
    isReading: (kind) =>
      Selection.isAttending.Consulting(attention) &&
      Option.exists(
        Round.findCard(round, attention.card),
        (card) => card.kind === kind && card.upright
      ),
    isStanding: (kind) =>
      Array.some(round.table, (card) => card.kind === kind && card.upright),
    moves: movesThisTurn(session),
    round,
  };
};

/** Superada la ronda y elegida la carta, no queda nada que enseñar. */
export const isLearned = ({ run }: Session.Session) => run.number > 1;

/** Al elegir cartas para una activación ya guía la mesa. */
export const advise = (scene: Scene): Option.Option<Advice> => {
  if (
    Selection.isAttending.Choosing(scene.attention) ||
    isLearned(scene.session)
  ) {
    return Option.none();
  }

  const facts = factsOf(scene);

  return pipe(
    Array.findFirst(steps, ({ isDue }) => isDue(facts)),
    Option.map(({ say }) => say(facts))
  );
};

export const begin = (maybePaused: Lesson["maybePaused"]): Lesson => ({
  hasTriedOrder: false,
  maybePaused,
});

export const deal = Session.resume(Option.some({ game: Game.start(SEED) }));

export const follow = (lesson: Lesson, { run }: Session.Session): Lesson => ({
  ...lesson,
  hasTriedOrder:
    lesson.hasTriedOrder || (run.round.turn === 1 && isAllTurned(run.round)),
});
