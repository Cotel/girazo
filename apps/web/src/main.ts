import "./style.css";
import type * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Effect, Option, pipe, Queue, Ref } from "effect";

import * as AudioSettings from "./audio-settings.ts";
import * as AudioStore from "./audio-store.ts";
import * as SaveStore from "./save-store.ts";
import * as Screen from "./screen/screen.ts";
import * as Selection from "./selection.ts";
import * as Session from "./session.ts";
import * as Cue from "./sound/cue.ts";
import * as Speaker from "./sound/speaker.ts";
import * as View from "./view.ts";

const quiet = (session: Session.Session): View.View => ({
  attention: Selection.idle,
  happenings: [],
  refused: null,
  session,
});

const attend = (
  view: View.View,
  attention: Selection.Attention
): View.View => ({ ...view, attention, happenings: [], refused: null });

const playMoves = (view: View.View, moves: readonly Move.Move[]): View.View =>
  Option.match(Session.playAll(view.session, moves), {
    onNone: () => attend(view, view.attention),
    onSome: ({ happenings, session }) => ({ ...quiet(session), happenings }),
  });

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

const undo = ({ session }: View.View) =>
  pipe(
    Session.undo(session),
    Option.map(quiet),
    Option.getOrElse(() => quiet(session))
  );

const respond = (
  view: View.View,
  intent: View.Intent
): Effect.Effect<View.View> => {
  const { attention, session } = view;
  const { round } = session.run;

  return View.IntentSchema.match(intent, {
    Activates: ({ card }) =>
      Effect.succeed(
        pipe(
          Round.findCard(round, card),
          Option.flatMap((found) => Selection.directMoves(round, found)),
          Option.match({
            onNone: () => refuse(view, card),
            onSome: (moves) => playMoves(view, moves),
          })
        )
      ),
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
    RemovesCard: ({ kind }) =>
      Effect.succeed(
        playMoves(view, [Move.MoveSchema.cases.RemoveCard.make({ kind })])
      ),
    StartsNew: () => Effect.map(Session.startNew, quiet),
    StepsBack: () => Effect.succeed(attend(view, Selection.idle)),
    TapsCard: (tapped) =>
      Effect.succeed(tapCard(view, Selection.tap(round, attention, tapped))),
    Undoes: () =>
      Effect.succeed(
        Selection.isAttending.Idle(attention) ? undo(view) : quiet(session)
      ),
  });
};

/** Hace los sonidos en los ratos muertos, para que el primero no tarde. */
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

  const maybeSave = yield* load;
  const session = yield* Session.resume(maybeSave);
  const intents = yield* Queue.unbounded<View.Intent>();

  const audioStore = yield* AudioStore.AudioStore;
  const heard = yield* audioStore.load;
  const audio = yield* Ref.make(heard);
  const audioChanges = yield* Queue.unbounded<AudioSettings.Change>();
  const speaker = Speaker.make(heard);

  const screen = yield* Effect.promise(() =>
    Screen.make({
      ask: (intent) => {
        Queue.offerUnsafe(intents, intent);
      },
      changeAudio: (change) => {
        Queue.offerUnsafe(audioChanges, change);
      },
      speaker,
    })
  );

  const showAudio = Effect.fn("showAudio")(function* showSettings(
    settings: AudioSettings.Settings
  ) {
    yield* Effect.sync(() => {
      speaker.tune(settings);
      screen.showAudio(settings);
    });
  });

  yield* showAudio(heard);
  yield* Effect.forkChild(
    Effect.forever(
      Effect.gen(function* answerAudioChange() {
        const change = yield* Queue.take(audioChanges);

        const settings = yield* Ref.updateAndGet(audio, (current) =>
          AudioSettings.apply(current, change)
        );

        yield* showAudio(settings);
        yield* audioStore.store(settings);
      })
    )
  );
  yield* Effect.forkChild(rehearse(speaker));

  const current = yield* Ref.make(quiet(session));

  const show = Effect.fn("show")(function* showView(view: View.View) {
    yield* Ref.set(current, view);
    yield* Effect.sync(() => {
      screen.render(view);
    });
    yield* store(Session.toSave(view.session));
  });

  yield* show(quiet(session));

  if (Option.isNone(maybeSave)) {
    yield* Effect.sync(screen.openIntro);
  }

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
    message.textContent =
      "La mesa no ha podido arrancar. Girazo necesita un navegador con WebGL.";
  }
});

Effect.runFork(
  program.pipe(
    Effect.provide([SaveStore.layerLocalStorage, AudioStore.layerLocalStorage]),
    Effect.tapCause((cause) =>
      Effect.andThen(Effect.logError(cause), showFailure)
    )
  )
);
