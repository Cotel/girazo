import "./style.css";
import * as Move from "@girazo/rules/move";
import { Effect, Option, pipe, Queue, Ref } from "effect";

import * as SaveStore from "./save-store.ts";
import * as Screen from "./screen/screen.ts";
import * as Selection from "./selection.ts";
import * as Session from "./session.ts";
import * as View from "./view.ts";

const { cases } = Move.MoveSchema;

const quiet = (session: Session.Session): View.View => ({
  happenings: [],
  refused: null,
  selection: Selection.empty,
  session,
});

const playMove = (view: View.View, move: Move.Move): View.View =>
  Option.match(Session.play(view.session, move), {
    onNone: () => ({ ...view, happenings: [], refused: null }),
    onSome: ({ happenings, session }) => ({ ...quiet(session), happenings }),
  });

const tapCard = (view: View.View, tap: Selection.Tap): View.View =>
  Selection.Tapped.$match(tap, {
    Plays: ({ move }) => playMove(view, move),
    Refuses: ({ card }) => ({ ...view, happenings: [], refused: card }),
    Selects: ({ selection }) => ({
      ...view,
      happenings: [],
      refused: null,
      selection,
    }),
  });

const respond = (
  view: View.View,
  intent: View.Intent
): Effect.Effect<View.View> => {
  const { selection, session } = view;

  return View.IntentSchema.match(intent, {
    Confirms: () =>
      Effect.succeed(
        Option.match(Selection.readyMove(session.round, selection), {
          onNone: () => view,
          onSome: (move) => playMove(view, move),
        })
      ),
    DealsNew: () => Effect.map(Session.dealNew, quiet),
    EndsTurn: () => Effect.succeed(playMove(view, cases.EndTurn.make({}))),
    Repeats: () => Effect.succeed(quiet(Session.repeat(session))),
    StopsStraightening: () =>
      Effect.succeed(playMove(view, cases.StopStraightening.make({}))),
    TapsCard: ({ card }) =>
      Effect.succeed(
        tapCard(view, Selection.tap(session.round, selection, card))
      ),
    Undoes: () =>
      Effect.succeed(
        Selection.isEmpty(selection)
          ? pipe(
              Session.undo(session),
              Option.map(quiet),
              Option.getOrElse(() => quiet(session))
            )
          : quiet(session)
      ),
  });
};

const program = Effect.gen(function* playGirazo() {
  const { load, store } = yield* SaveStore.SaveStore;

  const maybeSave = yield* load;
  const session = yield* Session.resume(maybeSave);
  const intents = yield* Queue.unbounded<View.Intent>();

  const screen = yield* Effect.promise(() =>
    Screen.make((intent) => {
      Queue.offerUnsafe(intents, intent);
    })
  );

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
    Effect.provide(SaveStore.layerLocalStorage),
    Effect.tapCause((cause) =>
      Effect.andThen(Effect.logError(cause), showFailure)
    )
  )
);
