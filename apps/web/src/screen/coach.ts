import { Array, Option, pipe } from "effect";

import * as Tutorial from "../tutorial.ts";
import * as View from "../view.ts";
import * as Words from "../words.ts";
import { byId, dialogById, element, picture } from "./element.ts";

const { cases } = View.IntentSchema;

const canHover = () => globalThis.matchMedia("(hover: hover)").matches;

/** Dónde está en el marcador cada cosa de la que se habla. */
const spots: Record<Tutorial.Spot, string> = {
  Goal: "goal",
  Price: "price",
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
      .closest("div")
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

  const leave = () => {
    ask(cases.LeavesTutorial.make({}));
  };

  const skipChoice = plainButton("Saltar tutorial", leave);

  skip.addEventListener("click", leave);
  dialogById("choice").querySelector(".footer > .primary")?.before(skipChoice);

  const repeat = plainButton("Jugar el tutorial", () => {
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

  const sayFarewell = (lesson: Tutorial.Lesson) => {
    const title = element("h2", "", "Ya sabes jugar");
    const start = element("button", "primary", Words.leaveTutorial(lesson));

    title.id = "farewell-title";
    start.type = "button";
    start.addEventListener("click", leave);
    farewell.replaceChildren(
      title,
      element("p", "", Words.farewell(lesson)),
      start
    );
    farewell.showModal();
  };

  return {
    render: ({ attention, maybeLesson, session }: View.View) => {
      const maybeAdvice = Option.flatMap(maybeLesson, (lesson) =>
        Tutorial.advise({ attention, canHover: canHover(), lesson, session })
      );

      const maybeFinished = Option.filter(maybeLesson, () =>
        Tutorial.isLearned(session)
      );

      skip.hidden = Option.isNone(maybeLesson);
      skipChoice.hidden = Option.isNone(maybeLesson);
      say(maybeAdvice);
      point(Option.flatMap(maybeAdvice, ({ maybeSpot }) => maybeSpot));

      if (Option.isNone(maybeFinished)) {
        farewell.close();
      } else if (!farewell.open) {
        sayFarewell(maybeFinished.value);
      }
    },
  };
};

export type Coach = ReturnType<typeof make>;
