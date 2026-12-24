import type * as Fate from "@girazo/rules/fate";
import * as Move from "@girazo/rules/move";
import type * as Run from "@girazo/rules/run";
import {
  Array,
  Context,
  Effect,
  Equal,
  Layer,
  Option,
  SynchronizedRef,
} from "effect";
import { SecureRandom } from "effect/crypto";
import { KeyValueStore } from "effect/persistence";

import * as Contract from "./contract.ts";
import * as Outbox from "./outbox.ts";
import * as Replay from "./replay.ts";

const currentKey = "girazo:history";
const markKey = "girazo:marked";

export interface Board {
  readonly fate: Fate.Fate;
  readonly run: Run.Run;
}

const checkpoint = Move.MoveSchema.isAnyOf([
  "EndTurn",
  "AddCard",
  "RemoveCard",
  "SkipCard",
]);

const observed = (
  previous: Contract.Snapshot,
  save: Contract.Save,
  { run }: Board
) => {
  if (save.hasGivenUp === true) {
    return Replay.giveUp(previous.results);
  }

  const { moves } = save.game;

  const maybeMove =
    moves.length > previous.game.moves.length
      ? Array.last(moves)
      : Option.none<Move.Move>();

  return Replay.advance(previous.results, run, maybeMove);
};

const shouldSend = (
  { game, hasGivenUp }: Contract.Save,
  before: Option.Option<Contract.Snapshot>
) =>
  hasGivenUp === true ||
  Option.exists(Array.last(game.moves), checkpoint) ||
  Option.match(before, {
    onNone: () => true,
    onSome: (previous) =>
      Array.isReadonlyArrayEmpty(previous.game.moves) ||
      game.moves.length < previous.game.moves.length,
  });

const isSameSave = (before: Contract.Snapshot, save: Contract.Save) =>
  before.hasGivenUp === save.hasGivenUp;

/** What this tab knows of the game it is writing down. */
interface Tab {
  readonly maybeCurrent: Option.Option<Contract.Snapshot>;
  readonly isOpening: boolean;
  readonly hasChangedElsewhere: boolean;
}

export class Recorder extends Context.Service<
  Recorder,
  {
    readonly record: (save: Contract.Save, board: Board) => Effect.Effect<void>;
    /** Another tab wrote in the storage they share. */
    readonly noticeChange: (
      change: Pick<StorageEvent, "key" | "newValue">
    ) => Effect.Effect<void>;
    /** Reads `#mark=1` or `#mark=0`, and gives the address back without it. */
    readonly applyMark: (hash: string) => Effect.Effect<Option.Option<string>>;
  }
>()("girazo/Recorder") {}

export const make = Effect.gen(function* makeRecorder() {
  const store = yield* KeyValueStore.KeyValueStore;
  const outbox = yield* Outbox.Outbox;
  const random = yield* SecureRandom.SecureRandom;
  const scope = yield* Effect.scope;

  const read = (name: string) =>
    store
      .get(name)
      .pipe(
        Effect.map(Option.fromNullishOr),
        Effect.orElseSucceed(Option.none<string>)
      );

  // Without storage the game is still recorded, until the tab closes.
  const write = (name: string, value: string) =>
    Effect.ignore(store.set(name, value));

  const maybeStored = yield* Effect.map(
    read(currentKey),
    Option.flatMap(Contract.decode)
  );

  const tab = yield* SynchronizedRef.make<Tab>({
    hasChangedElsewhere: false,
    isOpening: true,
    maybeCurrent: maybeStored,
  });

  const firstIdentity = Effect.gen(function* firstIdentity() {
    const maybeMark = yield* read(markKey);

    return {
      id: yield* random.uuidV4(),
      marked: Option.contains(maybeMark, "1"),
      revision: 1,
    };
  });

  const nextIdentity = Effect.fnUntraced(function* nextIdentity(
    previous: Contract.Snapshot,
    isForkRequired: boolean
  ) {
    const maybeSaved = yield* Effect.map(
      read(currentKey),
      Option.flatMap(Contract.decodeIdentity)
    );

    const isFork =
      isForkRequired ||
      Option.exists(
        maybeSaved,
        (item) => item.id === previous.id && item.revision !== previous.revision
      );

    return {
      id: isFork ? yield* random.uuidV4() : previous.id,
      marked: previous.marked,
      revision: isFork ? 1 : previous.revision + 1,
    };
  });

  const writeDown = Effect.fnUntraced(function* writeDown(
    { hasChangedElsewhere, isOpening, maybeCurrent }: Tab,
    save: Contract.Save,
    board: Board
  ) {
    const { game } = save;

    const maybeBefore = Option.filter(
      maybeCurrent,
      (item) => item.game.seed === game.seed
    );

    const unchanged = {
      hasChangedElsewhere,
      isOpening: false,
      maybeCurrent,
    } satisfies Tab;

    if (
      Option.exists(
        maybeBefore,
        (before) => before.game === game && isSameSave(before, save)
      )
    ) {
      return [false, unchanged] as const;
    }

    if (
      isOpening &&
      Option.exists(
        maybeBefore,
        (before) => Equal.equals(before.game, game) && isSameSave(before, save)
      )
    ) {
      return [
        false,
        {
          ...unchanged,
          maybeCurrent: Option.map(maybeBefore, (before) => ({
            ...before,
            ...save,
          })),
        },
      ] as const;
    }

    const maybeResults =
      !isOpening && Option.isSome(maybeBefore)
        ? Option.some(observed(maybeBefore.value, save, board))
        : Replay.reconstruct(board.fate, save);

    if (Option.isNone(maybeResults)) {
      return [false, unchanged] as const;
    }

    // An unchanged opening returned above. If the save and history disagree,
    // a reload must not revive the UUID of an already finished game.
    const identity = yield* Option.match(maybeBefore, {
      onNone: () => firstIdentity,
      onSome: (before) =>
        nextIdentity(before, isOpening || hasChangedElsewhere),
    });

    const snapshot = {
      ...identity,
      ...save,
      // A resumed run can include scores recorded by an older build.
      edition: Option.match(maybeBefore, {
        onNone: () => Contract.edition,
        onSome: ({ edition }) => edition,
      }),
      results: maybeResults.value,
    } satisfies Contract.Snapshot;

    yield* write(currentKey, JSON.stringify(snapshot));

    const isUntouched =
      Option.isNone(maybeBefore) &&
      Array.isReadonlyArrayEmpty(game.moves) &&
      save.hasGivenUp !== true;

    if (!isUntouched) {
      yield* outbox.enqueue(snapshot);
    }

    return [
      !isUntouched && shouldSend(save, maybeBefore),
      {
        hasChangedElsewhere: false,
        isOpening: false,
        maybeCurrent: Option.some(snapshot),
      },
    ] as const;
  });

  return Recorder.of({
    applyMark: Effect.fn("Recorder.applyMark")(function* applyMark(
      hash: string
    ) {
      const params = new URLSearchParams(hash.slice(1));
      const mark = params.get("mark");

      if (mark !== "1" && mark !== "0") {
        return Option.none();
      }

      yield* write(markKey, mark);
      params.delete("mark");

      return Option.some(params.size === 0 ? "" : `#${params.toString()}`);
    }),
    // The shared slot may already contain the next game by the time we play.
    noticeChange: ({ key, newValue }) =>
      SynchronizedRef.update(tab, (current) => ({
        ...current,
        hasChangedElsewhere:
          current.hasChangedElsewhere ||
          (key === currentKey &&
            Option.exists(current.maybeCurrent, ({ id }) =>
              Option.exists(
                Contract.decodeIdentity(newValue),
                (item) => item.id === id
              )
            )),
      })),
    record: Effect.fn("Recorder.record")(function* record(
      save: Contract.Save,
      board: Board
    ) {
      const isDue = yield* SynchronizedRef.modifyEffect(tab, (current) =>
        writeDown(current, save, board)
      );

      if (isDue) {
        yield* Effect.forkIn(outbox.drain, scope);
      }
    }),
  });
});

export const layer = Layer.effect(Recorder, make);
