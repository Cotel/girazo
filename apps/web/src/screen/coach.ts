import { Array, Option, pipe } from "effect";
import { gsap } from "gsap";

import * as Beats from "../beats.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Tutorial from "../tutorial.ts";
import * as View from "../view.ts";
import { byId, dialogById, element, picture } from "./element.ts";
import type { Told } from "./table.ts";

const { cases } = View.IntentSchema;

const { tutorial } = Catalogs.words;

const canHover = () => globalThis.matchMedia("(hover: hover)").matches;

/** Where on the screen each thing being talked about is. */
const spots: Record<Tutorial.Spot, string> = {
  EndTurn: "advance",
  Goal: "goal",
  Price: "price",
  Undo: "undo",
};

const plainButton = (text: string, press: () => void) => {
  const button = element("button", "plain", text);

  button.type = "button";
  button.addEventListener("click", press);

  return button;
};

const point = (maybeSpot: Option.Option<Tutorial.Spot>) => {
  for (const [spot, id] of Object.entries(spots)) {
    byId(id)
      .closest("button, div")
      ?.classList.toggle(
        "spot",
        Option.exists(maybeSpot, (pointed) => pointed === spot)
      );
  }
};

/** Lo que dice el tutorial, y las puertas para entrar y salir de él. */
export const make = (ask: (intent: View.Intent) => void) => {
  const note = byId("coach");
  const message = byId("message");
  const farewell = dialogById("farewell");
  const intro = dialogById("intro");
  const skip = byId("skip");
  const panel = byId("panel");

  const leave = () => {
    ask(cases.LeavesTutorial.make({}));
  };

  const skipChoice = plainButton(tutorial.skip, leave);

  skip.addEventListener("click", leave);
  dialogById("choice").querySelector(".footer > .primary")?.before(skipChoice);

  const repeat = plainButton(tutorial.play, () => {
    intro.close();
    ask(cases.StartsTutorial.make({}));
  });

  intro.querySelector("h2")?.after(repeat);

  farewell.addEventListener("cancel", (event) => {
    event.preventDefault();
    leave();
  });

  let said = "";

  const say = (maybeAdvice: Option.Option<Tutorial.Advice>) => {
    const lines = Option.match(maybeAdvice, {
      onNone: () => [],
      onSome: (advice) => advice.lines,
    });

    const text = Array.join(lines, " ");

    message.classList.remove("waiting");
    point(Option.flatMap(maybeAdvice, ({ maybeSpot }) => maybeSpot));
    note.hidden = Option.isNone(maybeAdvice);
    message.hidden = Option.isSome(maybeAdvice);

    // Repetir lo mismo haría que un lector de pantalla lo leyera otra vez.
    if (text === said) {
      return;
    }

    said = text;
    note.replaceChildren(
      ...pipe(
        Option.flatMap(maybeAdvice, ({ maybeCard }) => maybeCard),
        Option.map(picture),
        Option.toArray
      ),
      element("div", "", ...Array.map(lines, (line) => element("p", "", line)))
    );
  };

  let maybePending: Option.Option<gsap.core.Tween> = Option.none();
  let understoodAt = 0;

  /** Primero se ve la jugada y luego se habla de ella. */
  const sayInTime = (
    maybeAdvice: Option.Option<Tutorial.Advice>,
    { beats, goesBack, isNewRound }: Told
  ) => {
    const { time } = gsap.ticker;

    if (goesBack || isNewRound) {
      understoodAt = 0;
    } else if (Array.isReadonlyArrayNonEmpty(beats)) {
      understoodAt = time + Beats.understoodAt(beats);
    }

    Option.map(maybePending, (pending) => pending.kill());
    maybePending = Option.none();

    if (Option.isNone(maybeAdvice) || understoodAt <= time) {
      say(maybeAdvice);

      return;
    }

    // Mientras, sigue la nota de antes. Si no había, tampoco habla la mesa.
    message.classList.add("waiting");
    maybePending = Option.some(
      gsap.delayedCall(understoodAt - time, say, [maybeAdvice])
    );
  };

  const sayFarewell = ({ maybePaused }: Tutorial.Lesson) => {
    const hasPaused = Option.isSome(maybePaused);
    const title = element("h2", "", tutorial.done);

    const start = element(
      "button",
      "primary",
      hasPaused ? tutorial.leavePaused : tutorial.leave
    );

    title.id = "farewell-title";
    start.type = "button";
    start.addEventListener("click", leave);
    farewell.replaceChildren(
      title,
      element("p", "", hasPaused ? tutorial.farewellPaused : tutorial.farewell),
      start
    );
    farewell.showModal();
  };

  return {
    render: ({ attention, maybeLesson, session }: View.View, told: Told) => {
      const maybeAdvice = Option.flatMap(maybeLesson, (lesson) =>
        Tutorial.advise({
          attention,
          canHover: canHover(),
          lesson,
          session,
          words: Catalogs.words,
        })
      );

      const maybeFinished = Option.filter(maybeLesson, () =>
        Tutorial.isLearned(session)
      );

      skip.hidden = Option.isNone(maybeLesson);
      panel.classList.toggle("teaching", Option.isSome(maybeLesson));
      skipChoice.hidden = Option.isNone(maybeLesson);
      sayInTime(maybeAdvice, told);

      if (Option.isNone(maybeFinished)) {
        farewell.close();
      } else if (!farewell.open) {
        sayFarewell(maybeFinished.value);
      }
    },
  };
};

export type Coach = ReturnType<typeof make>;
