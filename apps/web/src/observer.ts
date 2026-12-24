import * as Contract from "@girazo/history/contract";
import * as Courier from "@girazo/history/courier";
import * as Outbox from "@girazo/history/outbox";
import * as Recorder from "@girazo/history/recorder";
import { Context, Effect, Layer, Option } from "effect";
import { SecureRandom } from "effect/crypto";
import { KeyValueStore } from "effect/persistence";

import type * as Session from "./session.ts";

/** Is told of every game saved, to keep its history. */
export class Observer extends Context.Service<
  Observer,
  {
    readonly observe: (
      save: Session.Save,
      session: Session.Session
    ) => Effect.Effect<void>;
  }
>()("girazo/Observer") {}

const layerOff = Layer.succeed(Observer, { observe: () => Effect.void });

// From here on, functions: a layer made on loading would stay in the builds that
// do not record.
const courierFetch = () =>
  Layer.succeed(Courier.Courier, {
    send: (snapshot) =>
      Effect.tryPromise((signal) =>
        fetch(Contract.path, {
          body: JSON.stringify(snapshot),
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          method: "POST",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal,
        })
      ).pipe(
        Effect.map(({ status }) => status),
        Effect.timeout("10 seconds"),
        Effect.option
      ),
  });

// A browser can refuse localStorage: the games are then kept in memory.
const storage = () =>
  KeyValueStore.layerStorage(() => localStorage).pipe(
    Layer.catchCause(() => KeyValueStore.layerMemory)
  );

// A plain listener, not a `Stream`: when the page goes away, what does not
// start inside the event does not start at all.
const on = <Name extends keyof WindowEventMap>(
  name: Name,
  respond: (event: WindowEventMap[Name]) => Effect.Effect<void>
) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const listening = new AbortController();

      window.addEventListener(
        name,
        (event) => {
          Effect.runFork(respond(event));
        },
        { signal: listening.signal }
      );

      return listening;
    }),
    (listening) =>
      Effect.sync(() => {
        listening.abort();
      })
  );

const layerRecording = () =>
  Layer.effect(
    Observer,
    Effect.gen(function* recordGames() {
      const recorder = yield* Recorder.Recorder;
      const outbox = yield* Outbox.Outbox;

      const readMark = Effect.gen(function* readMark() {
        const maybeHash = yield* recorder.applyMark(location.hash);

        if (Option.isSome(maybeHash)) {
          history.replaceState(
            history.state,
            "",
            location.pathname + location.search + maybeHash.value
          );
        }
      });

      yield* readMark;
      yield* on("hashchange", () => readMark);
      yield* on("storage", recorder.noticeChange);
      yield* on("online", () => outbox.resume);
      yield* on("pagehide", () => outbox.drain);
      yield* Effect.forkScoped(outbox.watch);

      return Observer.of({
        // Recording must never interrupt the game.
        observe: (save, session) =>
          Effect.ignoreCause(recorder.record(save, session)),
      });
    })
  ).pipe(
    Layer.provide(Recorder.layer),
    Layer.provide(Outbox.layer),
    Layer.provide([storage(), courierFetch(), SecureRandom.layerWebCrypto]),
    Layer.catchCause(() => layerOff)
  );

/** Only the published site records games: `vite.config.ts` decides. */
export const layer = import.meta.env.GIRAZO_RECORDS
  ? layerRecording()
  : layerOff;
