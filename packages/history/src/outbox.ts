import {
  Array,
  Boolean,
  Context,
  Effect,
  Function,
  Layer,
  Option,
  Ref,
  Schedule,
  Schema,
  Semaphore,
  SynchronizedRef,
} from "effect";
import { KeyValueStore } from "effect/persistence";

import * as Contract from "./contract.ts";
import * as Courier from "./courier.ts";

const key = "girazo:outbox:2";

// Tabs opened before the shop cannot read its games and would write over them.
const oldKey = "girazo:outbox";
const limit = 12;

// The server has it, or will never take it: sending it again changes nothing.
const isSettled = (status: number) => [204, 400, 413, 415].includes(status);

const decodeQueue = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Array(Contract.SnapshotSchema).check(Schema.isMaxLength(limit))
  )
);

const readQueue = (value: string | undefined) =>
  Option.getOrElse(decodeQueue(value), Array.empty<Contract.Snapshot>);

interface Pending {
  readonly games: readonly Contract.Snapshot[];
  /** What this tab last saw stored: anything else came from another tab. */
  readonly stored: string | undefined;
}

/** Games wait here, in the browser, until the server has them. */
export class Outbox extends Context.Service<
  Outbox,
  {
    readonly enqueue: (snapshot: Contract.Snapshot) => Effect.Effect<void>;
    /** Sends what waits, unless the last attempt failed. */
    readonly drain: Effect.Effect<void>;
    /** Tries again after a failure. */
    readonly resume: Effect.Effect<void>;
    /** Tries again every two minutes, until it fails three times in a row. */
    readonly watch: Effect.Effect<void>;
  }
>()("girazo/Outbox") {}

export const make = Effect.gen(function* makeOutbox() {
  const store = yield* KeyValueStore.KeyValueStore;
  const { send } = yield* Courier.Courier;

  const read = (name: string) =>
    Effect.orElseSucceed(store.get(name), Function.constUndefined);

  // Without storage the games still wait in memory.
  const persist = (pending: Pending, games: readonly Contract.Snapshot[]) => {
    const stored = JSON.stringify(games);

    return store.set(key, stored).pipe(
      Effect.as({ games, stored }),
      Effect.orElseSucceed(() => ({ ...pending, games }))
    );
  };

  const refresh = Effect.fnUntraced(function* refresh(pending: Pending) {
    const stored = yield* read(key);

    return stored === pending.stored
      ? pending
      : {
          games: Option.getOrElse(decodeQueue(stored), () => pending.games),
          stored,
        };
  });

  const stored = yield* read(key);

  const pending = yield* SynchronizedRef.make<Pending>({
    games: readQueue(stored),
    stored,
  });

  // An old tab still open may send the same games: the server keeps only one.
  const left = yield* Effect.map(read(oldKey), readQueue);

  if (Array.isReadonlyArrayNonEmpty(left)) {
    yield* SynchronizedRef.updateEffect(pending, (current) =>
      persist(current, Array.takeRight([...left, ...current.games], limit))
    );
    yield* Effect.ignore(store.set(oldKey, "[]"));
  }

  // Another tab may have written since: every change starts by reading again.
  const change = (
    edit: (games: readonly Contract.Snapshot[]) => readonly Contract.Snapshot[]
  ) =>
    SynchronizedRef.updateEffect(pending, (current) =>
      Effect.flatMap(refresh(current), (fresh) =>
        persist(fresh, edit(fresh.games))
      )
    );

  const failures = yield* Ref.make(0);
  const isCooling = yield* Ref.make(false);
  const oneAtATime = yield* Semaphore.make(1);

  const sendAll = Effect.gen(function* sendAll() {
    const { games } = yield* SynchronizedRef.updateAndGetEffect(
      pending,
      refresh
    );

    for (const snapshot of games) {
      const maybeStatus = yield* send(snapshot);

      if (!Option.exists(maybeStatus, isSettled)) {
        yield* Ref.update(failures, (count) => count + 1);
        yield* Ref.set(isCooling, true);

        return;
      }

      yield* Ref.set(failures, 0);
      // A newer revision may have arrived while this one was on its way.
      yield* change(
        Array.filter(
          (item) =>
            item.id !== snapshot.id || item.revision !== snapshot.revision
        )
      );
    }
  });

  const drain = Semaphore.withPermit(
    oneAtATime,
    Effect.when(sendAll, Effect.map(Ref.get(isCooling), Boolean.not))
  ).pipe(Effect.asVoid);

  const resume = Effect.andThen(Ref.set(isCooling, false), drain);

  return Outbox.of({
    drain,
    enqueue: (snapshot) =>
      change((games) =>
        Array.takeRight(
          [...Array.filter(games, (item) => item.id !== snapshot.id), snapshot],
          limit
        )
      ),
    resume,
    watch: Effect.gen(function* retry() {
      if ((yield* Ref.get(failures)) < 3) {
        yield* resume;
      }
    }).pipe(Effect.repeat(Schedule.spaced("2 minutes")), Effect.asVoid),
  });
});

export const layer = Layer.effect(Outbox, make);
