import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option } from "effect";
import { gsap } from "gsap";

import type { Glyph } from "../art/drawings.ts";
import * as Selection from "../selection.ts";
import * as Session from "../session.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import * as ActionButton from "./action-button.ts";
import * as Chooser from "./chooser.ts";
import { byId, dialogById, element, glyph, picture } from "./element.ts";
import * as Motion from "./motion.ts";

type Ask = ActionButton.Ask;

type Action = ActionButton.Action;

const { cases } = View.IntentSchema;

interface ChoiceWords {
  readonly confirm: string;
  readonly cost: string;
}

const choiceWords = (
  round: Round.Round,
  { amount }: Activation.Plan,
  means: Activation.Means
): ChoiceWords => {
  const total = Activation.totalFor(round.price, amount);

  const words: Record<Activation.Means, ChoiceWords> = {
    Freezing: {
      confirm: `Congelar ${total} y enderezar ${amount}`,
      cost: `Congelas ${total} ${total === 1 ? "girada" : "giradas"}.`,
    },
    Cloning: {
      confirm: "Clonar",
      cost: "El clon entra de pie y dura este turno.",
    },
    Drawing: {
      confirm: `Poner ${total} y enderezar ${amount}`,
      cost: `Pones ${Words.cards(total)} del mazo, ${total === 1 ? "girada" : "giradas"}.`,
    },
    FreezingForRound: {
      confirm: "Congelar y sumar",
      cost: "Congelas otra girada para toda la ronda.",
    },
    Points: {
      confirm: `Pagar ${total} y enderezar ${amount}`,
      cost: `Pagas ${Words.points(total)}. Te quedarán ${round.points - total}.`,
    },
    Removing: {
      confirm: `Quitar ${total} y enderezar ${amount}`,
      cost: `Quitas ${Words.cards(total)} hasta la próxima ronda.`,
    },
    Turning: {
      confirm: `Girar ${total} y enderezar ${amount}`,
      cost: `Giras ${total === 1 ? "otra carta" : `otras ${total} cartas`} sin activar.`,
    },
  };

  return words[means];
};

const aimWords: Record<Card.Aim, string> = {
  Cloning: "Elige qué carta clonas.",
  FreezingForRound: "Elige qué girada congelas.",
};

const some = (text: string, intent: View.Intent, isReady = true) =>
  Option.some({ intent, isReady, text });

/** Lo que se está eligiendo, con sus palabras de pago. */
const choosing = ({ attention, session }: View.View) =>
  Option.gen(function* choosingWords() {
    const { round } = session.run;

    const { plan } = yield* Option.liftPredicate(
      attention,
      Selection.isAttending.Choosing
    );

    const { kind } = yield* Round.findCard(round, plan.source);
    const means = yield* Activation.meansOf(round, plan.source);

    return { kind, plan, words: choiceWords(round, plan, means) };
  });

const isOver = Run.StageSchema.isAnyOf(["Lost", "Won"]);

/** Lo que se puede hacer al acabar la partida, lo principal delante. */
const endings = ({
  maybeLesson,
}: View.View): Array.NonEmptyReadonlyArray<Action> =>
  Option.match(maybeLesson, {
    onNone: () => [
      { intent: cases.StartsNew.make({}), isReady: true, text: "Otra partida" },
    ],
    onSome: (lesson) => [
      {
        intent: cases.StartsTutorial.make({}),
        isReady: true,
        text: "Probar otra vez",
      },
      {
        intent: cases.LeavesTutorial.make({}),
        isReady: true,
        text: Words.leaveTutorial(lesson),
      },
    ],
  });

const actionOf = (view: View.View): Option.Option<Action> => {
  const { round, stage } = view.session.run;

  const maybeChoosing = choosing(view);

  if (Option.isSome(maybeChoosing)) {
    const { plan, words } = maybeChoosing.value;

    return some(
      words.confirm,
      cases.Confirms.make({}),
      Activation.isComplete(round, plan)
    );
  }

  if (isOver(stage)) {
    return Option.some(Array.headNonEmpty(endings(view)));
  }

  return Round.PhaseSchema.guards.Playing(round.phase)
    ? some(
        round.turn === Round.TURNS ? "Terminar ronda" : "Terminar turno",
        cases.EndsTurn.make({})
      )
    : Option.none();
};

/** Lo que cambiaría el marcador si el turno acabara ahora. */
const forecast = (round: Round.Round) => {
  const eyes = Round.uprightEyes(round).length;

  const frozen = round.turn === Round.TURNS ? Round.penalized(round).length : 0;

  const parts = [
    ...(eyes > 0 ? [`+${eyes * 3} por ojos de pie`] : []),
    ...(frozen > 0 ? [`-${frozen * 2} por congeladas`] : []),
  ];

  return Array.isReadonlyArrayEmpty(parts)
    ? ""
    : `Si acabas ahora: ${Array.join(parts, ", ")}.`;
};

const canHover = () => globalThis.matchMedia("(hover: hover)").matches;

const signs: readonly (readonly [Glyph, string])[] = [
  ["Turn", "girar"],
  ["Straighten", "enderezar"],
  ["Purse", "puntos"],
  ["Freeze", "congelar"],
  ["FreezeRound", "congelar toda la ronda"],
  ["Place", "poner del mazo"],
  ["PlaceTurned", "poner girada"],
  ["Remove", "quitar de la mesa"],
  ["Clone", "clon"],
  ["Pile", "carta en el mazo"],
];

export const make = ({
  ask,
  setTableVisible,
}: {
  ask: Ask;
  setTableVisible: (isVisible: boolean) => void;
}) => {
  const points = byId("points");
  const message = byId("message");
  const deck = byId("deck");
  const intro = dialogById("intro");
  const result = dialogById("result");
  const help = byId("help");
  const chooser = Chooser.make({ ask, setTableVisible });

  const undo = ActionButton.make("plain", ask);
  const primary = ActionButton.make("primary", ask);

  byId("actions").append(undo.node, primary.node);

  const close = element("button", "primary", "A jugar");

  close.type = "button";
  close.addEventListener("click", () => {
    intro.close();
  });

  const title = element("h2", "", "Cómo se juega");

  title.id = "intro-title";
  intro.append(
    title,
    element(
      "ol",
      "",
      ...Array.map(Words.howToPlay, (line) => element("li", "", line))
    ),
    element(
      "ul",
      "signs",
      ...Array.map(signs, ([name, meaning]) =>
        element("li", "", glyph(name), meaning)
      )
    ),
    close
  );

  // El foco va al botón del final: sin esto, en un móvil bajo la ayuda se
  // abriría ya desplazada hasta abajo.
  const openIntro = () => {
    intro.showModal();
    intro.scrollTop = 0;
  };

  help.addEventListener("click", openIntro);

  const counter = { value: 0 };

  const countTo = (value: number, delay: number) => {
    gsap.to(counter, {
      delay: Motion.isReduced() ? 0 : delay,
      duration: Motion.isReduced() ? 0 : 0.35,
      onUpdate: () => {
        points.textContent = `${Math.round(counter.value)}`;
      },
      overwrite: true,
      value,
    });

    if (value > counter.value && !Motion.isReduced()) {
      gsap.fromTo(
        points,
        { scale: 1.45 },
        { delay, duration: 0.5, ease: "elastic.out(1, 0.4)", scale: 1 }
      );
    }
  };

  const say = (kinds: readonly Card.Kind[], lines: readonly string[]) => {
    message.replaceChildren(
      ...Array.map(kinds, picture),
      element(
        "div",
        "",
        ...Array.map(
          Array.filter(lines, (line) => line !== ""),
          (line, index) => element("p", index === 0 ? "" : "soft", line)
        )
      )
    );
  };

  const sayChoosing = (
    round: Round.Round,
    { kind, plan, words }: Option.Option.Value<ReturnType<typeof choosing>>
  ) => {
    const isAiming = plan.targets.length < plan.amount;

    const aiming = Option.match(Card.aim(kind), {
      onNone: () =>
        `Elige qué enderezas: ${plan.targets.length} de ${plan.amount}.`,
      onSome: (aim) => aimWords[aim],
    });

    const next = isAiming
      ? aiming
      : `Elige con qué pagas: ${plan.payWith.length} de ${Activation.cardsToPay(round, plan)}.`;

    say(
      [kind],
      [
        words.cost,
        Activation.isComplete(round, plan)
          ? "Confirma, o toca otra carta para cambiar."
          : next,
      ]
    );
  };

  const sayArrival = (
    round: Round.Round,
    maybeArrived: Option.Option<Card.Id>
  ) => {
    const free = "Elige una girada: se endereza gratis.";

    const maybeCard = Option.flatMap(maybeArrived, (id) =>
      Round.findCard(round, id)
    );

    Option.match(maybeCard, {
      onNone: () => {
        const reason =
          Round.freeSpaces(round) === 0
            ? "la mesa está llena"
            : "no quedan cartas";

        say([], [`Turno ${round.turn}: no llega carta, ${reason}.`, free]);
      },
      onSome: ({ kind }) => {
        say([kind], [`Turno ${round.turn}: llega esta carta.`, free]);
      },
    });
  };

  const sayPhase = (run: Run.Run) => {
    const { round } = run;

    if (Round.PhaseSchema.guards.ChoosingFree(round.phase)) {
      sayArrival(round, round.phase.maybeArrived);

      return;
    }

    if (Round.PhaseSchema.guards.Finished(round.phase)) {
      say(
        [],
        [
          Run.reachedGoal(run)
            ? `Ronda ${run.number} superada con ${Words.points(round.points)}.`
            : Words.missing(Run.goalOf(run) - round.points),
        ]
      );

      return;
    }

    const doubling = round.isDoubling
      ? "Lo próximo que sumes vale el doble."
      : "";

    say(
      [],
      [
        doubling ||
          (canHover()
            ? "Pasa por una carta para verla. Clic para usarla."
            : "Toca una carta para verla y usarla."),
        forecast(round) || "Termina el turno cuando quieras.",
      ]
    );
  };

  const showDeck = (round: Round.Round) => {
    const left = Array.filter(Card.KindSchema.literals, (kind) =>
      Array.contains(round.drawPile, kind)
    );

    if (Array.isReadonlyArrayEmpty(left)) {
      deck.replaceChildren("vacío");

      return;
    }

    deck.classList.toggle("many", left.length > 6);
    deck.replaceChildren(
      ...Array.map(left, (kind) => {
        const copies = Array.filter(
          round.drawPile,
          (other) => other === kind
        ).length;

        return element(
          "span",
          "",
          picture(kind),
          copies > 1 ? `x${copies}` : ""
        );
      })
    );
  };

  const showResult = (view: View.View) => {
    const { session } = view;
    const { run } = session;
    const { number, round, stage } = run;
    const goal = Run.goalOf(run);
    const totals = Session.pointsByTurn(session);
    const hasWon = Run.StageSchema.guards.Won(stage);

    const heading = element(
      "h2",
      "",
      hasWon ? "¡Has ganado!" : `Pierdes en la ronda ${number}`
    );

    heading.id = "result-title";

    const turns = Array.map(totals, (total, index) => {
      const gained = total - (totals[index - 1] ?? 0);

      return element(
        "li",
        "",
        `Turno ${index + 1}`,
        element("b", "", gained < 0 ? `${gained}` : `+${gained}`)
      );
    });

    const buttons = Array.map(endings(view), (ending, index) => {
      const button = ActionButton.make(index === 0 ? "primary" : "plain", ask);

      button.show(Option.some(ending));

      return button.node;
    });

    result.replaceChildren(
      heading,
      element("p", "total", element("b", "", `${round.points}`), ` de ${goal}`),
      element("ul", "turns", ...turns),
      element(
        "p",
        "",
        hasWon
          ? `Has superado las ${Run.ROUNDS} rondas. Tu mazo final:`
          : `${Words.missing(goal - round.points)} Tu mazo:`
      ),
      element("div", "final-deck", ...Array.map(run.deck, picture)),
      element("div", "buttons", ...buttons)
    );
    result.showModal();
    Array.headNonEmpty(buttons).focus();
  };

  let finalTimer: gsap.core.Tween | null = null;

  return {
    /** Lleva el foco a confirmar cuando se juega con teclado. */
    focusPrimary: () => {
      primary.node.focus();
    },
    openIntro,
    render: (view: View.View) => {
      const { run } = view.session;
      const { round, stage } = run;

      const isGain = Array.some(view.happenings, Round.Happened.$is("Scored"));

      if (round.points !== counter.value) {
        countTo(round.points, isGain ? 0.75 : 0);
      }

      byId("round").textContent = `${run.number}/${Run.ROUNDS}`;
      byId("goal").textContent = `${Run.goalOf(run)}`;
      byId("double").hidden = !round.isDoubling;
      byId("turn").textContent = `${round.turn}/${Round.TURNS}`;
      byId("price").textContent = Round.PhaseSchema.guards.ChoosingFree(
        round.phase
      )
        ? "0"
        : `${round.price}`;
      showDeck(round);
      Option.match(choosing(view), {
        onNone: () => {
          sayPhase(run);
        },
        onSome: (chosen) => {
          sayChoosing(round, chosen);
        },
      });

      const hasSelection = Selection.isAttending.Choosing(view.attention);

      const isFinished = Round.PhaseSchema.guards.Finished(round.phase);

      undo.show(
        isFinished
          ? Option.none()
          : Option.some({
              intent: cases.Undoes.make({}),
              isReady:
                hasSelection || Option.isSome(Session.undo(view.session)),
              text: hasSelection ? "Cancelar" : "Deshacer",
            })
      );
      primary.show(actionOf(view));

      finalTimer?.kill();

      if (isFinished) {
        // Al volver a una partida guardada no hay final que esperar a ver.
        const wait = Motion.isReduced() ? 0.3 : 1.7;
        const hasJustEnded = Array.isReadonlyArrayNonEmpty(view.happenings);

        finalTimer = gsap.delayedCall(hasJustEnded ? wait : 0.05, () => {
          if (isOver(stage)) {
            showResult(view);
          } else {
            chooser.open(run);
          }
        });
      } else {
        result.close();
        chooser.close();
      }
    },
  };
};

export type Hud = ReturnType<typeof make>;
