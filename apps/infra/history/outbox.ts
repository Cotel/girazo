import { Array, Effect, Option, Schedule, Schema } from "effect";

import * as Contract from "./contract.ts";

const key = "girazo:outbox";
const limit = 12;

export interface StoragePort {
  readonly read: (key: string) => string | null;
  readonly write: (key: string, value: string) => void;
}

export const storage: StoragePort = {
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

const decodeQueue = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Array(Contract.SnapshotSchema).check(Schema.isMaxLength(limit))
  )
);

export const post = (snapshot: Contract.Snapshot) =>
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

export const make = (store: StoragePort, send: typeof post) => {
  let pending: readonly Contract.Snapshot[] = Option.getOrElse(
    decodeQueue(store.read(key)),
    () => []
  );

  let busy = false;
  let cooling = false;
  let failures = 0;
  let requested = false;

  const persist = () => {
    store.write(key, JSON.stringify(pending));
  };

  const enqueue = (snapshot: Contract.Snapshot) => {
    pending = Array.takeRight(
      [...Array.filter(pending, (item) => item.id !== snapshot.id), snapshot],
      limit
    );
    persist();
  };

  const drain = Effect.gen(function* drainQueue() {
    if (cooling) {
      return;
    }

    if (busy) {
      requested = true;

      return;
    }

    busy = true;

    try {
      do {
        requested = false;

        for (const snapshot of pending) {
          const response = yield* Effect.option(send(snapshot));

          if (
            Option.isNone(response) ||
            ![204, 400, 413, 415].includes(response.value.status)
          ) {
            failures += 1;
            cooling = true;

            return;
          }

          failures = 0;

          // A newer revision may have arrived while this request was in flight.
          pending = Array.filter(pending, (item) => item !== snapshot);
          persist();
        }
      } while (requested);
    } finally {
      busy = false;
    }
  });

  const resume = Effect.gen(function* retryPending() {
    cooling = false;
    yield* drain;
  });

  const watch = Effect.repeat(
    Effect.suspend(() => (failures < 3 ? resume : Effect.void)),
    Schedule.spaced("2 minutes")
  );

  return { drain, enqueue, resume, watch };
};
