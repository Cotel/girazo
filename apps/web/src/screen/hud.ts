import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Option, pipe, Result, Schema } from "effect";
import { gsap } from "gsap";

import * as Selection from "../selection.ts";
import * as Session from "../session.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import * as Legend from "./legend.ts";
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

const { element } = Legend;

/** Un segundo toque sin querer no debe pulsar el botón que acaba de cambiar. */
const SETTLE_MS = 350;

const byId = (id: string) => {
  const found = document.querySelector<HTMLElement>(`#${id}`);

  if (found === null) {
    throw new Error(`Falta #${id} en index.html`);
  }

  return found;
};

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

const payWords = (round: Round.Round, payment: Card.Payment) => {
  const { price } = round;

  const words: Record<Card.Payment, { choose: string; confirm: string }> = {
    Blocking: {
      choose: `Bloquea ${Words.cards(price)} girada${price === 1 ? "" : "s"}.`,
      confirm: `Bloquear ${price} y enderezar`,
    },
    Points: {
      choose: `Pagas ${Words.points(price)}. Te quedarán ${round.points - price}.`,
      confirm: `Pagar ${Words.points(price)}`,
    },
    Turning: {
      choose: `Gira ${Words.cards(price)} de pie, sin su efecto.`,
      confirm: `Girar ${price} y enderezar`,
    },
  };

  return words[payment];
};

const some = (text: string, intent: View.Intent, isReady = true) =>
  Option.some({ intent, isReady, text });

const actionsOf = ({ selection, session }: View.View): Actions => {
  const { round } = session;

  return Round.PhaseSchema.match(round.phase, {
    ChoosingFree: () => ({
      maybePrimary: Option.none(),
      maybeSecondary: Option.none(),
    }),
    Finished: () => ({
      maybePrimary: some("Repetir reparto", cases.Repeats.make({})),
      maybeSecondary: some("Otro reparto", cases.DealsNew.make({})),
    }),
    Playing: () => ({
      maybePrimary: some(
        round.turn === Round.TURNS ? "Terminar ronda" : "Terminar turno",
        cases.EndsTurn.make({})
      ),
      maybeSecondary: Option.none(),
    }),
    Straightening: () => ({
      maybePrimary: Option.flatMap(Round.payment(round), (payment) =>
        some(
          payWords(round, payment).confirm,
          cases.Confirms.make({}),
          Option.isSome(Selection.readyMove(round, selection))
        )
      ),
      maybeSecondary: some("Dejarlo", cases.StopsStraightening.make({})),
    }),
  });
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

/** Si girar esta carta daría algo que enderezar y con qué pagarlo. */
const canStraightenWith = (round: Round.Round, card: Card.Card) =>
  pipe(
    Round.play(round, Move.MoveSchema.cases.Turn.make({ card: card.id })),
    Result.getSuccess,
    Option.exists(({ round: { phase } }) =>
      Round.PhaseSchema.guards.Straightening(phase)
    )
  );

const now = (round: Round.Round, card: Card.Card) => {
  if (Card.isBlocked(card, round.turn)) {
    return `Bloqueada hasta que acabe el turno ${Option.getOrElse(card.maybeBlockedThrough, () => round.turn)}.`;
  }

  if (!card.upright) {
    return "Ya está girada.";
  }

  if (Option.isNone(Card.straightener(card.kind))) {
    return `Ahora: +${Round.pointsForTurning(round, card)}.`;
  }

  return canStraightenWith(round, card)
    ? `Ahora enderezar cuesta ${round.price}.`
    : "Ahora no enderezaría nada.";
};

export const make = (ask: Ask) => {
  const icons = Legend.makeIcons();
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
  byId("legend").append(
    element("h2", "", "Qué hace cada carta"),
    Legend.make(icons)
  );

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
    Legend.make(icons),
    close
  );

  // El foco va al botón del final: sin esto, en un móvil bajo la ayuda se
  // abriría ya desplazada hasta abajo.
  const openIntro = () => {
    intro.showModal();
    intro.scrollTop = 0;
  };

  help.addEventListener("click", openIntro);

  let shown: View.View | null = null;
  let maybePeeked: Option.Option<Card.Id> = Option.none();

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
      ...Array.map(kinds, icons),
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

  const sayStraightening = (view: View.View, source: Card.Id) => {
    const { round } = view.session;

    const kinds = Array.map(
      Option.toArray(Round.findCard(round, source)),
      ({ kind }) => kind
    );

    const words = Option.map(Round.payment(round), (payment) =>
      payWords(round, payment)
    );

    if (Selection.isEmpty(view.selection)) {
      say(kinds, [
        "Elige qué carta enderezas.",
        Option.match(words, {
          onNone: () => "",
          onSome: ({ choose }) => choose,
        }),
      ]);

      return;
    }

    const isPoints = Option.contains(Round.payment(round), "Points");

    say(kinds, [
      Option.match(words, { onNone: () => "", onSome: ({ choose }) => choose }),
      isPoints
        ? "Confirma, o toca otra carta para cambiar."
        : `Elegidas: ${view.selection.payWith.length} de ${round.price}.`,
    ]);
  };

  const sayPlaying = (round: Round.Round) => {
    const maybeCard = Option.flatMap(maybePeeked, (id) =>
      Round.findCard(round, id)
    );

    if (Option.isNone(maybeCard)) {
      say(
        [],
        [
          "Toca una carta de pie para girarla.",
          forecast(round) || "Termina el turno cuando quieras.",
        ]
      );

      return;
    }

    const card = maybeCard.value;

    say(
      [card.kind],
      [`${Words.effects[card.kind]} ${now(round, card)}`, forecast(round)]
    );
  };

  const sayPhase = (view: View.View) => {
    const { round } = view.session;

    Round.PhaseSchema.match(round.phase, {
      ChoosingFree: () => {
        const arrived = Array.map(
          Array.takeRight(round.table, 1),
          ({ kind }) => kind
        );

        say(arrived, [
          `Turno ${round.turn}: llega esta carta.`,
          "Elige una girada: se endereza gratis.",
        ]);
      },
      Finished: () => {
        say(
          [],
          [
            Round.hasWon(round)
              ? `Ganas con ${Words.points(round.points)}.`
              : `Te faltan ${Words.points(Round.GOAL - round.points)}.`,
          ]
        );
      },
      Playing: () => {
        sayPlaying(round);
      },
      Straightening: ({ source }) => {
        sayStraightening(view, source);
      },
    });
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

        return element("span", "", icons(kind), copies > 1 ? `x${copies}` : "");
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
    peek: (next: Option.Option<Card.Id>) => {
      maybePeeked = next;

      if (shown !== null) {
        sayPhase(shown);
      }
    },
    pointsBox: () => points.getBoundingClientRect(),
    render: (view: View.View) => {
      const { round } = view.session;

      shown = view;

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
      sayPhase(view);

      const { maybePrimary, maybeSecondary } = actionsOf(view);

      const hasSelection = !Selection.isEmpty(view.selection);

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
