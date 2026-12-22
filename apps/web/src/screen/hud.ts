import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option, Schema } from "effect";
import { gsap } from "gsap";

import type { Glyph } from "../art/drawings.ts";
import * as Selection from "../selection.ts";
import * as Session from "../session.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import { byId, element, glyph, picture } from "./element.ts";
import * as Motion from "./motion.ts";

type Ask = (intent: View.Intent) => void;

interface Action {
  readonly intent: View.Intent;
  readonly isReady: boolean;
  readonly text: string;
}

interface Actions {
  readonly maybePrimary: Option.Option<Action>;
  readonly maybeSecondary: Option.Option<Action>;
}

const { cases } = View.IntentSchema;

/** Un segundo toque sin querer no debe pulsar el botón que acaba de cambiar. */
const SETTLE_MS = 350;

const dialogById = (id: string) =>
  Schema.decodeUnknownSync(Schema.instanceOf(HTMLDialogElement))(byId(id));

const makeButton = (className: string, ask: Ask) => {
  const node = element("button", className);

  let current: Action | null = null;
  let changedAt = 0;

  node.type = "button";
  node.addEventListener("click", () => {
    const isSettled = performance.now() - changedAt > SETTLE_MS;

    if (current?.isReady === true && isSettled) {
      ask(current.intent);
    }
  });

  return {
    node,
    show: (maybeAction: Option.Option<Action>) => {
      const next = Option.getOrNull(maybeAction);

      node.hidden = next === null;

      if (next !== null) {
        if (current?.intent._tag !== next.intent._tag) {
          changedAt = performance.now();
        }

        node.textContent = next.text;
        node.setAttribute("aria-disabled", `${!next.isReady}`);
      }

      current = next;
    },
  };
};

const payWords = (
  round: Round.Round,
  plan: Activation.Plan,
  payment: Card.Payment
) => {
  const { amount } = plan;
  const total = Activation.totalFor(round.price, amount);

  const words: Record<Card.Payment, { confirm: string; cost: string }> = {
    Blocking: {
      confirm: `Bloquear ${total} y enderezar ${amount}`,
      cost: `Bloqueas ${total} ${total === 1 ? "girada" : "giradas"}.`,
    },
    Points: {
      confirm: `Pagar ${total} y enderezar ${amount}`,
      cost: `Pagas ${Words.points(total)}. Te quedarán ${round.points - total}.`,
    },
    Turning: {
      confirm: `Girar ${total} y enderezar ${amount}`,
      cost: `Giras ${total === 1 ? "otra carta" : `otras ${total} cartas`} sin activar.`,
    },
  };

  return words[payment];
};

const some = (text: string, intent: View.Intent, isReady = true) =>
  Option.some({ intent, isReady, text });

/** Lo que se está eligiendo, con sus palabras de pago. */
const choosing = ({ attention, session: { round } }: View.View) =>
  Option.gen(function* choosingWords() {
    const { plan } = yield* Option.liftPredicate(
      attention,
      Selection.isAttending.Choosing
    );

    const { kind } = yield* Round.findCard(round, plan.source);
    const { payment } = yield* Card.straightener(kind);

    return { kind, plan, words: payWords(round, plan, payment) };
  });

const actionsOf = (view: View.View): Actions => {
  const { round } = view.session;

  const maybeChoosing = choosing(view);

  if (Option.isSome(maybeChoosing)) {
    const { plan, words } = maybeChoosing.value;

    return {
      maybePrimary: some(
        words.confirm,
        cases.Confirms.make({}),
        Activation.isComplete(round, plan)
      ),
      maybeSecondary: Option.none(),
    };
  }

  if (Round.PhaseSchema.guards.Finished(round.phase)) {
    return {
      maybePrimary: some("Repetir reparto", cases.Repeats.make({})),
      maybeSecondary: some("Otro reparto", cases.DealsNew.make({})),
    };
  }

  return {
    maybePrimary: Round.PhaseSchema.guards.Playing(round.phase)
      ? some(
          round.turn === Round.TURNS ? "Terminar ronda" : "Terminar turno",
          cases.EndsTurn.make({})
        )
      : Option.none(),
    maybeSecondary: Option.none(),
  };
};

/** Lo que cambiaría el marcador si el turno acabara ahora. */
const forecast = (round: Round.Round) => {
  const eyes = Round.uprightEyes(round).length;

  const blocked =
    round.turn === Round.TURNS ? Round.penalized(round).length : 0;

  const parts = [
    ...(eyes > 0 ? [`+${eyes * 3} por ojos de pie`] : []),
    ...(blocked > 0 ? [`-${blocked * 2} por bloqueadas`] : []),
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
  ["Block", "bloquear"],
];

export const make = (ask: Ask) => {
  const points = byId("points");
  const message = byId("message");
  const deck = byId("deck");
  const intro = dialogById("intro");
  const result = dialogById("result");
  const help = byId("help");

  const undo = makeButton("plain", ask);
  const secondary = makeButton("plain", ask);
  const primary = makeButton("primary", ask);

  byId("actions").append(undo.node, secondary.node, primary.node);
  byId("goal").textContent = `${Round.GOAL}`;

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

    const next = isAiming
      ? `Elige qué enderezas: ${plan.targets.length} de ${plan.amount}.`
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

  const sayPhase = (round: Round.Round) => {
    if (Round.PhaseSchema.guards.ChoosingFree(round.phase)) {
      const arrived = Array.map(
        Array.takeRight(round.table, 1),
        ({ kind }) => kind
      );

      say(arrived, [
        `Turno ${round.turn}: llega esta carta.`,
        "Elige una girada: se endereza gratis.",
      ]);

      return;
    }

    if (Round.PhaseSchema.guards.Finished(round.phase)) {
      say(
        [],
        [
          Round.hasWon(round)
            ? `Ganas con ${Words.points(round.points)}.`
            : Words.missing(Round.GOAL - round.points),
        ]
      );

      return;
    }

    say(
      [],
      [
        canHover()
          ? "Pasa por una carta para verla. Clic para usarla."
          : "Toca una carta para verla y usarla.",
        forecast(round) || "Termina el turno cuando quieras.",
      ]
    );
  };

  const showDeck = (round: Round.Round) => {
    const left = Array.filter(Array.dedupe(Card.deck), (kind) =>
      Array.contains(round.drawPile, kind)
    );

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

  const showResult = (session: Session.Session) => {
    const { round } = session;
    const totals = Session.pointsByTurn(session);

    const heading = element(
      "h2",
      "",
      Round.hasWon(round) ? "¡Conseguido!" : "No llega"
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

    const again = makeButton("primary", ask);
    const other = makeButton("plain", ask);

    again.show(
      Option.some({
        intent: cases.Repeats.make({}),
        isReady: true,
        text: "Repetir reparto",
      })
    );
    other.show(
      Option.some({
        intent: cases.DealsNew.make({}),
        isReady: true,
        text: "Otro reparto",
      })
    );

    result.replaceChildren(
      heading,
      element(
        "p",
        "total",
        element("b", "", `${round.points}`),
        ` de ${Round.GOAL}`
      ),
      element("ul", "turns", ...turns),
      element(
        "p",
        "",
        `Tu mejor ronda con este reparto: ${session.best ?? round.points}.`
      ),
      element("div", "buttons", other.node, again.node)
    );
    result.showModal();
    again.node.focus();
  };

  let resultTimer: gsap.core.Tween | null = null;

  return {
    /** Lleva el foco a confirmar cuando se juega con teclado. */
    focusPrimary: () => {
      primary.node.focus();
    },
    openIntro,
    pointsBox: () => points.getBoundingClientRect(),
    render: (view: View.View) => {
      const { round } = view.session;

      const isGain = Array.some(view.happenings, Round.Happened.$is("Scored"));

      if (round.points !== counter.value) {
        countTo(round.points, isGain ? 0.75 : 0);
      }

      byId("turn").textContent = `${round.turn}/${Round.TURNS}`;
      byId("price").textContent = Round.PhaseSchema.guards.ChoosingFree(
        round.phase
      )
        ? "0"
        : `${round.price}`;
      showDeck(round);
      Option.match(choosing(view), {
        onNone: () => {
          sayPhase(round);
        },
        onSome: (chosen) => {
          sayChoosing(round, chosen);
        },
      });

      const { maybePrimary, maybeSecondary } = actionsOf(view);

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
      secondary.show(maybeSecondary);
      primary.show(maybePrimary);

      resultTimer?.kill();

      if (isFinished) {
        resultTimer = gsap.delayedCall(Motion.isReduced() ? 0.3 : 1.7, () => {
          showResult(view.session);
        });
      } else {
        result.close();
      }
    },
  };
};

export type Hud = ReturnType<typeof make>;
