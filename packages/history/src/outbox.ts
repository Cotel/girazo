import {
  Array,
  Boolean,
  Context,
  Effect,
  Equal,
  Layer,
  Option,
  pipe,
  Ref,
  Schedule,
  Schema,
  Semaphore,
  SynchronizedRef,
} from "effect";
import { KeyValueStore } from "effect/persistence";

import * as Contract from "./contract.ts";
import * as Courier from "./courier.ts";

const key = "girazo:outbox:6";

// Tabs opened before the shop, the passive cards, the rising price of removing,
// the first deck of 7 or a Top that counts itself cannot read what came later
// and would write over it.
const oldKeys = [
  "girazo:outbox",
  "girazo:outbox:2",
  "girazo:outbox:3",
  "girazo:outbox:4",
  "girazo:outbox:5",
];

const limit = 12;

// The server has it, or will never take it: sending it again changes nothing.
const isSettled = (status: number) => [204, 400, 413, 415].includes(status);

const decodeQueue = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Array(Contract.SnapshotSchema).check(Schema.isMaxLength(limit))
  )
);

const readQueue = (maybeStored: Option.Option<string>) =>
  pipe(
    maybeStored,
    Option.flatMap(decodeQueue),
    Option.getOrElse(Array.empty<Contract.Snapshot>)
  );

interface Pending {
  readonly games: readonly Contract.Snapshot[];
  /** What this tab last saw stored: anything else came from another tab. */
  readonly maybeStored: Option.Option<string>;
}

export class Outbox extends Context.Service<
  Outbox,
  {
    readonly enqueue: (snapshot: Contract.Snapshot) => Effect.Effect<void>;
    /** Does nothing after a failure, until `resume`. */
    readonly drain: Effect.Effect<void>;
    readonly resume: Effect.Effect<void>;
    /** Gives up after three failures in a row. */
    readonly watch: Effect.Effect<void>;
  }
>()("girazo/Outbox") {}

export const make = Effect.gen(function* makeOutbox() {
  const store = yield* KeyValueStore.KeyValueStore;
  const { send } = yield* Courier.Courier;

  const read = (name: string) =>
    store
      .get(name)
      .pipe(
        Effect.map(Option.fromNullishOr),
        Effect.orElseSucceed(Option.none<string>)
      );

  // Without storage the games still wait in memory.
  const persist = (pending: Pending, games: readonly Contract.Snapshot[]) => {
    const stored = JSON.stringify(games);

    return store.set(key, stored).pipe(
      Effect.as({ games, maybeStored: Option.some(stored) }),
      Effect.orElseSucceed(() => ({ ...pending, games }))
    );
  };

  const refresh = Effect.fnUntraced(function* refresh(pending: Pending) {
    const maybeStored = yield* read(key);

    return Equal.equals(maybeStored, pending.maybeStored)
      ? pending
      : {
          games: pipe(
            maybeStored,
            Option.flatMap(decodeQueue),
            Option.getOrElse(() => pending.games)
          ),
          maybeStored,
        };
  });

  const maybeStored = yield* read(key);

  const pending = yield* SynchronizedRef.make<Pending>({
    games: readQueue(maybeStored),
    maybeStored,
  });

  // An old tab still open may send the same games: the server keeps only one.
  const left = yield* Effect.map(
    Effect.forEach(oldKeys, read),
    Array.flatMap(readQueue)
  );

  if (Array.isReadonlyArrayNonEmpty(left)) {
    yield* SynchronizedRef.updateEffect(pending, (current) =>
      persist(current, Array.takeRight([...left, ...current.games], limit))
    );
    yield* Effect.forEach(oldKeys, (name) =>
      Effect.ignore(store.set(name, "[]"))
    );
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
