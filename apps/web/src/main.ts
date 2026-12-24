import "./style.css";
import type * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Effect, Option, pipe, Queue, Ref } from "effect";

import * as Catalogs from "./language/catalogs.ts";
import * as Observer from "./observer.ts";
import * as SaveStore from "./save-store.ts";
import * as Motion from "./screen/motion.ts";
import * as Page from "./screen/page.ts";
import * as Screen from "./screen/screen.ts";
import * as Selection from "./selection.ts";
import * as Session from "./session.ts";
import * as SettingsDesk from "./settings-desk.ts";
import * as SettingsStore from "./settings-store.ts";
import * as Cue from "./sound/cue.ts";
import * as Speaker from "./sound/speaker.ts";
import * as Tutorial from "./tutorial.ts";
import * as View from "./view.ts";

const quiet = (session: Session.Session): View.View => ({
  attention: Selection.idle,
  happenings: [],
  maybeLesson: Option.none(),
  refused: null,
  session,
});

const teach = (
  session: Session.Session,
  lesson: Tutorial.Lesson
): View.View => ({ ...quiet(session), maybeLesson: Option.some(lesson) });

/** The same game, further on or further back. */
const carryOn = (view: View.View, session: Session.Session): View.View => ({
  ...quiet(session),
  maybeLesson: Option.map(view.maybeLesson, (lesson) =>
    Tutorial.follow(lesson, session)
  ),
});

const attend = (
  view: View.View,
  attention: Selection.Attention
): View.View => ({ ...view, attention, happenings: [], refused: null });

const follow = (
  view: View.View,
  maybePlayed: Option.Option<Session.Played>
): View.View =>
  Option.match(maybePlayed, {
    onNone: () => attend(view, view.attention),
    onSome: ({ happenings, session }) => ({
      ...carryOn(view, session),
      happenings,
    }),
  });

const playMoves = (view: View.View, moves: readonly Move.Move[]): View.View =>
  follow(view, Session.playAll(view.session, moves));

const refuse = (view: View.View, card: Card.Id): View.View => ({
  ...attend(view, view.attention),
  refused: card,
});

const tapCard = (view: View.View, tap: Selection.Tap): View.View =>
  Selection.Tapped.$match(tap, {
    Attends: ({ attention }) => attend(view, attention),
    Plays: ({ moves }) => playMoves(view, moves),
    Refuses: ({ card }) => refuse(view, card),
  });

const playCard = (
  view: View.View,
  card: Card.Id,
  movesOf: typeof Selection.directMoves
) => {
  const { round } = view.session.run;

  return pipe(
    Round.findCard(round, card),
    Option.flatMap((found) => movesOf(round, found)),
    Option.match({
      onNone: () => refuse(view, card),
      onSome: (moves) => playMoves(view, moves),
    })
  );
};

const undo = (view: View.View) =>
  carryOn(
    view,
    Option.getOrElse(Session.undo(view.session), () => view.session)
  );

const startTutorial = ({ maybeLesson, session }: View.View) => {
  const maybePaused = Option.match(maybeLesson, {
    onNone: () => Option.some(session),
    onSome: (lesson) => lesson.maybePaused,
  });

  return Effect.map(Tutorial.deal, (dealt) =>
    teach(dealt, Tutorial.begin(maybePaused))
  );
};

const leaveTutorial = ({ maybeLesson }: View.View) =>
  pipe(
    Option.flatMap(maybeLesson, ({ maybePaused }) => maybePaused),
    Option.match({
      onNone: () => Session.startNew,
      onSome: Effect.succeed,
    }),
    Effect.map(quiet)
  );

const respond = (
  view: View.View,
  intent: View.Intent
): Effect.Effect<View.View> => {
  const { attention, session } = view;
  const { round } = session.run;

  return View.IntentSchema.match(intent, {
    Activates: ({ card }) =>
      Effect.succeed(playCard(view, card, Selection.directMoves)),
    AddsCard: ({ kind }) =>
      Effect.succeed(
        playMoves(view, [Move.MoveSchema.cases.AddCard.make({ kind })])
      ),
    ChoosesOption: ({ amount, card }) =>
      Effect.succeed(
        Option.match(Selection.chooseOption(round, card, amount), {
          onNone: () => refuse(view, card),
          onSome: (next) => attend(view, next),
        })
      ),
    Confirms: () =>
      Effect.succeed(
        Option.match(Selection.readyMoves(round, attention), {
          onNone: () => view,
          onSome: (moves) => playMoves(view, moves),
        })
      ),
    EndsTurn: () =>
      Effect.succeed(
        Selection.isAttending.Choosing(attention)
          ? view
          : playMoves(view, [Move.MoveSchema.cases.EndTurn.make({})])
      ),
    // The tutorial has its own way out.
    GivesUp: () =>
      Effect.succeed(
        Option.isSome(view.maybeLesson) ? view : quiet(Session.giveUp(session))
      ),
    LeavesTutorial: () => leaveTutorial(view),
    RemovesCard: ({ kind }) =>
      Effect.succeed(
        playMoves(view, [Move.MoveSchema.cases.RemoveCard.make({ kind })])
      ),
    RenewsOffer: ({ price }) =>
      Effect.succeed(follow(view, Session.renewOffer(session, price))),
    SkipsCard: () =>
      Effect.succeed(
        playMoves(view, [Move.MoveSchema.cases.SkipCard.make({})])
      ),
    StartsNew: () => Effect.map(Session.startNew, quiet),
    StartsTutorial: () => startTutorial(view),
    StepsBack: () => Effect.succeed(attend(view, Selection.idle)),
    TapsCard: (tapped) =>
      Effect.succeed(tapCard(view, Selection.tap(round, attention, tapped))),
    TiltsCard: ({ card }) =>
      Effect.succeed(playCard(view, card, Selection.tiltMoves)),
    Undoes: () =>
      Effect.succeed(
        Selection.isAttending.Idle(attention)
          ? undo(view)
          : carryOn(view, session)
      ),
  });
};

/** Makes the sounds in idle time, so the first one is not late. */
const rehearse = (speaker: Speaker.Speaker) =>
  Effect.gen(function* rehearseCues() {
    yield* Effect.sleep("1 second");
    yield* Effect.forEach(
      Cue.all,
      (cue) =>
        Effect.andThen(
          Effect.sync(() => {
            speaker.prepare(cue);
          }),
          Effect.sleep("40 millis")
        ),
      { discard: true }
    );
  });

const program = Effect.gen(function* playGirazo() {
  const { load, store } = yield* SaveStore.SaveStore;

  const { observe } = yield* Observer.Observer;
  const maybeSave = yield* load;

  const opening = yield* Option.match(maybeSave, {
    onNone: () =>
      Effect.map(Tutorial.deal, (dealt) =>
        teach(dealt, Tutorial.begin(Option.none()))
      ),
    onSome: () => Effect.map(Session.resume(maybeSave), quiet),
  });

  const intents = yield* Queue.unbounded<View.Intent>();

  const desk = yield* SettingsDesk.make;
  const speaker = Speaker.make(desk.current());

  const screen = yield* Effect.promise(() =>
    Screen.make({
      ask: (intent) => {
        Queue.offerUnsafe(intents, intent);
      },
      changeSettings: desk.change,
      speaker,
    })
  );

  yield* Effect.sync(() => {
    desk.watch((settings) => {
      Motion.choose(settings.motion);
      speaker.tune(settings);
      screen.showSettings(settings);
    });
  });
  yield* Effect.forkChild(rehearse(speaker));

  const current = yield* Ref.make(opening);

  const show = Effect.fn("show")(function* showView(view: View.View) {
    yield* Ref.set(current, view);
    yield* Effect.sync(() => {
      screen.render(view);
    });

    // The tutorial is not saved: it would overwrite the game that is waiting.
    if (Option.isNone(view.maybeLesson)) {
      const save = Session.toSave(view.session);
      yield* store(save);
      yield* observe(save, view.session);
    }
  });

  yield* show(opening);

  return yield* Effect.forever(
    Effect.gen(function* answerIntent() {
      const intent = yield* Queue.take(intents);
      const view = yield* Ref.get(current);
      const next = yield* respond(view, intent);

      yield* show(next);
    })
  );
});

const showFailure = Effect.sync(() => {
  const message = document.querySelector("#message");

  if (message !== null) {
    message.textContent = Catalogs.words.page.failure;
  }
});

Effect.runFork(
  Effect.sync(Page.write).pipe(
    Effect.andThen(program),
    Effect.provide([
      SaveStore.layerLocalStorage,
      SettingsStore.layerLocalStorage,
      Observer.layer,
    ]),
    Effect.tapCause((cause) =>
      Effect.andThen(Effect.logError(cause), showFailure)
    )
  )
);
