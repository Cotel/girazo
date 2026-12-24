import * as Contract from "@girazo/history/contract";
import * as Outbox from "@girazo/history/outbox";
import * as Recorder from "@girazo/history/recorder";
import { Effect, Function, Option } from "effect";

import type * as Session from "./session.ts";

type Observe = (save: Session.Save, session: Session.Session) => void;

const storage: Outbox.StoragePort = {
  read(name) {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  write(name, value) {
    try {
      localStorage.setItem(name, value);
    } catch {
      // The in-memory queue still works without local storage.
    }
  },
};

const post = (snapshot: Contract.Snapshot) =>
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
  ).pipe(Effect.timeout("10 seconds"));

const readMark = () => {
  const maybeHash = Recorder.applyMark(storage, location.hash);

  if (Option.isSome(maybeHash)) {
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search + maybeHash.value
    );
  }
};

const record = (): Observe => {
  try {
    const queue = Outbox.make(storage, post);
    readMark();
    window.addEventListener("hashchange", readMark);
    const recorder = Recorder.recorder(storage, queue);
    window.addEventListener("storage", recorder.onStorage);
    Effect.runFork(queue.watch);
    window.addEventListener("online", () => {
      Effect.runFork(queue.resume);
    });
    window.addEventListener("pagehide", () => {
      Effect.runFork(queue.drain);
    });

    return (save, session) => {
      try {
        recorder.record(save, session);
      } catch {
        // Recording must never interrupt the intent loop.
      }
    };
  } catch {
    return Function.constVoid;
  }
};

/** Only the published site records games: `vite.config.ts` decides. */
export const connect = (): Observe =>
  import.meta.env.GIRAZO_RECORDS ? record() : Function.constVoid;
