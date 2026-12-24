import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option } from "effect";
import { gsap } from "gsap";

import * as Beats from "../beats.ts";
import * as Ending from "../ending.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Selection from "../selection.ts";
import * as Session from "../session.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import * as ActionButton from "./action-button.ts";
import * as Chooser from "./chooser.ts";
import { byId, dialogById, element, glyph, picture } from "./element.ts";
import * as Icons from "./icons.ts";
import * as Motion from "./motion.ts";
import type { Told } from "./table.ts";
import type { Viewer } from "./viewer.ts";

type Ask = ActionButton.Ask;

type Action = ActionButton.Action;

const { cases } = View.IntentSchema;

const { words } = Catalogs;

/** What is being chosen, with the words for its payment. */
const choosing = ({ attention, session }: View.View) =>
  Option.gen(function* choosingWords() {
    const { round } = session.run;

    const { plan } = yield* Option.liftPredicate(
      attention,
      Selection.isAttending.Choosing
    );

    const { kind } = yield* Round.findCard(round, plan.source);
    const means = yield* Activation.meansOf(round, plan.source);

    return { deal: Words.deal(words, round, { means, plan }), kind, plan };
  });

/** What can be done once the game is over, main action first. */
const endings = ({
  maybeLesson,
}: View.View): Array.NonEmptyReadonlyArray<Action> =>
  Option.match(maybeLesson, {
    onNone: () => [
      {
        icon: "Again",
        intent: cases.StartsNew.make({}),
        isReady: true,
        text: words.buttons.newGame,
      },
    ],
    onSome: ({ maybePaused }) => [
      {
        icon: "Again",
        intent: cases.StartsTutorial.make({}),
        isReady: true,
        text: words.tutorial.retry,
      },
      {
        intent: cases.LeavesTutorial.make({}),
        isReady: true,
        text: Option.isSome(maybePaused)
          ? words.tutorial.leavePaused
          : words.tutorial.leave,
      },
    ],
  });

const actionOf = (view: View.View): Option.Option<Action> => {
  const { round, stage } = view.session.run;

  const maybeChoosing = choosing(view);

  if (Option.isSome(maybeChoosing)) {
    const { deal, plan } = maybeChoosing.value;

    return Option.some({
      icon: "Confirm",
      intent: cases.Confirms.make({}),
      isReady: Activation.isComplete(round, plan),
      text: deal.confirm,
    });
  }

  if (Ending.isOver(stage)) {
    return Option.some(Array.headNonEmpty(endings(view)));
  }

  if (!Round.PhaseSchema.guards.Playing(round.phase)) {
    return Option.none();
  }

  const isLast = round.turn === Round.TURNS;

  return Option.some({
    icon: isLast ? "EndRound" : "EndTurn",
    intent: cases.EndsTurn.make({}),
    isReady: true,
    text: isLast ? words.buttons.endRound : words.buttons.endTurn,
  });
};

const gaveUpWords = ({ maybeLeftAt, run }: Session.Session) =>
  Option.map(maybeLeftAt, (stage) =>
    Run.isBetweenRounds(stage)
      ? words.ending.gaveUpAfter(run.number)
      : words.ending.gaveUp(run.number)
  );

const finishedWords = (run: Run.Run) =>
  Run.reachedGoal(run)
    ? `${words.chooser.beaten(run.number, run.round.points)}.`
    : words.ending.short(Run.goalOf(run) - run.round.points);

const endingWords = (session: Session.Session) => {
  const { run } = session;

  if (Run.StageSchema.guards.Won(run.stage)) {
    return { summary: words.ending.beatAll, title: words.ending.won };
  }

  return Option.match(gaveUpWords(session), {
    onNone: () => ({
      summary: words.ending.fellShort(Run.goalOf(run) - run.round.points),
      title: words.ending.lost(run.number),
    }),
    onSome: (title) => ({ summary: words.ending.yourDeck, title }),
  });
};

/** How long to celebrate or regret before covering the table. */
const savoring = Run.StageSchema.match({
  Choosing: () => 0.75,
  Lost: () => 0.95,
  Playing: () => 0,
  Shopping: () => 0.75,
  Won: () => 1.5,
});

const waitFor = ({ stage }: Run.Run, beats: readonly Beats.Beat[]) =>
  // With nothing to celebrate, the ending shows as soon as the figures are
  // read.
  Beats.understoodAt(beats) + (Motion.isReduced() ? 0 : savoring(stage));

/** The signs help explains, in the order it shows them. */
const signs = [
  "Turn",
  "Straighten",
  "Upright",
  "Purse",
  "Freeze",
  "Lock",
  "Place",
  "PlaceTurned",
  "Remove",
  "Clone",
  "Ephemeral",
  "Pile",
] as const;

/** What help says of the rules the game is played with. */
const helpFor = (rules: Pick<Round.Round, "edition">) => {
  const { help } = words;
  const hasLocks = Round.hasLocks(rules);

  return {
    rules: Array.map(help.rules, (rule) =>
      hasLocks && rule === help.iceRule ? help.iceRuleWithLocks : rule
    ),
    signs: Array.filter(signs, (name) => hasLocks || name !== "Lock"),
  };
};

const buttonSigns = ["Undo", "EndTurn", "EndRound", "Progress"] as const;

export const make = ({
  ask,
  openProgress,
  setTableVisible,
  viewer,
}: {
  ask: Ask;
  openProgress: () => void;
  setTableVisible: (isVisible: boolean) => void;
  viewer: Viewer;
}) => {
  const message = byId("message");
  const intro = dialogById("intro");
  const result = dialogById("result");
  const help = byId("help");

  const chooser = Chooser.make({
    ask,
    openProgress,
    setTableVisible,
    viewer,
  });

  const undo = ActionButton.make("plain", ask);
  const primary = ActionButton.make("primary", ask);

  undo.node.id = "undo";
  primary.node.id = "advance";
  byId("actions").append(undo.node, primary.node);

  const close = element("button", "primary", words.buttons.play);

  close.type = "button";
  close.addEventListener("click", () => {
    intro.close();
  });

  const title = element("h2", "", words.help.title);

  const ruleList = element("ol", "");
  const signList = element("ul", "signs");

  title.id = "intro-title";
  intro.append(title, ruleList, signList, element("div", "buttons", close));

  let maybeExplained: Option.Option<Round.Edition> = Option.none();

  const explain = ({ edition }: Round.Round) => {
    if (Option.contains(maybeExplained, edition)) {
      return;
    }

    const { rules, signs: shown } = helpFor({ edition });

    maybeExplained = Option.some(edition);
    ruleList.replaceChildren(
      ...Array.map(rules, (line) => element("li", "", line))
    );
    signList.replaceChildren(
      ...Array.map(shown, (name) =>
        element("li", "", glyph(name), words.help.signs[name])
      ),
      ...Array.map(buttonSigns, (icon) =>
        element("li", "", Icons.draw(icon), words.help.signs[icon])
      )
    );
  };

  // Focus goes to the last button: without this, on a phone the help would open
  // already scrolled to the bottom.
  const openIntro = () => {
    intro.showModal();
    intro.scrollTop = 0;
  };

  help.addEventListener("click", openIntro);

  /** Only what is needed to go on is written; the rest is just read aloud. */
  const say = ({
    shown = [],
    spoken = [],
  }: {
    readonly shown?: readonly string[];
    readonly spoken?: readonly string[];
  }) => {
    message.replaceChildren(
      ...Array.map(spoken, (line) => element("p", "spoken", line)),
      ...Array.map(shown, (line) => element("p", "", line))
    );
  };

  const sayChoosing = (
    round: Round.Round,
    { deal, kind, plan }: Option.Option.Value<ReturnType<typeof choosing>>
  ) => {
    const isAiming = plan.targets.length < plan.amount;

    const aiming = Option.match(Round.aimOf(round, kind), {
      onNone: () => words.choosing.straighten(plan.targets.length, plan.amount),
      onSome: (aim) => words.choosing.aim[aim],
    });

    const canPayWithTargets = Option.exists(
      Card.straightener(kind),
      ({ payment }) => Round.paysForItself(payment)
    );

    const askPayment = canPayWithTargets
      ? words.choosing.freeze
      : words.choosing.payWith;

    const next = isAiming
      ? aiming
      : askPayment(plan.payWith.length, Activation.cardsToPay(round, plan));

    say({
      shown: [
        deal.cost,
        Activation.isComplete(round, plan)
          ? words.choosing.confirmOrChange
          : next,
      ],
    });
  };

  const sayArrival = (
    round: Round.Round,
    maybeArrived: Option.Option<Card.Id>
  ) => {
    const free = words.state.chooseFree;

    const maybeCard = Option.flatMap(maybeArrived, (id) =>
      Round.findCard(round, id)
    );

    Option.match(maybeCard, {
      onNone: () => {
        say({
          shown: [
            Round.freeSpaces(round) === 0
              ? words.arrival.fullTable
              : words.arrival.emptyDeck,
            free,
          ],
        });
      },
      onSome: ({ kind }) => {
        say({
          shown: [free],
          spoken: [words.arrival.drawn(words.cards.names[kind])],
        });
      },
    });
  };

  const sayPhase = (session: Session.Session) => {
    const { run } = session;
    const { round } = run;

    if (Round.PhaseSchema.guards.ChoosingFree(round.phase)) {
      sayArrival(round, round.phase.maybeArrived);

      return;
    }

    if (Round.PhaseSchema.guards.Finished(round.phase)) {
      say({
        spoken: [
          Option.getOrElse(gaveUpWords(session), () => finishedWords(run)),
        ],
      });

      return;
    }

    say({
      spoken:
        round.multiplier > 1
          ? [words.scoreboard.multiplying(round.multiplier)]
          : [],
    });
  };

  const showResult = (view: View.View) => {
    const { session } = view;
    const { run } = session;
    const { round } = run;
    const { summary, title: ended } = endingWords(session);
    const totals = Session.pointsByTurn(session);
    const heading = element("h2", "", ended);

    heading.id = "result-title";

    const turns = Array.map(totals, (total, index) => {
      const gained = total - (totals[index - 1] ?? 0);

      return element(
        "li",
        "",
        words.turnNumber(index + 1),
        element("b", "", gained < 0 ? `${gained}` : `+${gained}`)
      );
    });

    const buttons = Array.map(endings(view), (ending, index) => {
      const button = ActionButton.make(index === 0 ? "primary" : "plain", ask);

      button.show(Option.some({ ...ending, icon: undefined }));

      return button.node;
    });

    result.replaceChildren(
      heading,
      element(
        "p",
        "total",
        element("b", "", `${round.points}`),
        ` ${words.scoreboard.of(Run.goalOf(run))}`
      ),
      element("ul", "turns", ...turns),
      element("p", "", summary),
      element("div", "final-deck", ...Array.map(run.deck, picture)),
      element("div", "buttons", ...buttons)
    );
    result.showModal();
    Array.headNonEmpty(buttons).focus();
  };

  let finalTimer: gsap.core.Tween | null = null;

  return {
    /** Moves focus to confirm when playing with the keyboard. */
    focusPrimary: () => {
      primary.node.focus();
    },
    openIntro,
    render: (view: View.View, { beats, goesOn }: Told) => {
      const { run } = view.session;
      const { round, stage } = run;

      explain(round);

      Option.match(choosing(view), {
        onNone: () => {
          sayPhase(view.session);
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
              icon: hasSelection ? "Cancel" : "Undo",
              intent: cases.Undoes.make({}),
              isReady:
                hasSelection || Option.isSome(Session.undo(view.session)),
              text: hasSelection ? words.buttons.cancel : words.buttons.undo,
            })
      );
      primary.show(actionOf(view));

      finalTimer?.kill();

      if (chooser.isOpen() && Run.isBetweenRounds(stage)) {
        chooser.show(view.session);
      } else if (isFinished) {
        // On returning to a saved game there is no ending to wait for.
        const wait = goesOn ? waitFor(run, beats) : 0.05;

        finalTimer = gsap.delayedCall(wait, () => {
          if (Ending.isOver(stage)) {
            chooser.close();
            showResult(view);
          } else {
            chooser.show(view.session);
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
