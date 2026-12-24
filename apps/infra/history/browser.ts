import type * as Fate from "@girazo/rules/fate";
import * as Move from "@girazo/rules/move";
import type * as Run from "@girazo/rules/run";
import { Array, Effect, Equal, Function, Option } from "effect";
import { SecureRandom } from "effect/crypto";

import * as Contract from "./contract.ts";
import * as Outbox from "./outbox.ts";
import * as Replay from "./replay.ts";

const currentKey = "girazo:history";
const markKey = "girazo:marked";

interface Board {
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

const uuid = Effect.gen(function* uuid() {
  const random = yield* SecureRandom.SecureRandom;

  return yield* random.uuidV4();
}).pipe(Effect.provide(SecureRandom.layerWebCrypto));

export const applyMark = (store: Outbox.StoragePort, hash: string) => {
  const params = new URLSearchParams(hash.slice(1));
  const mark = params.get("mark");

  if (mark !== "1" && mark !== "0") {
    return Option.none<string>();
  }

  store.write(markKey, mark);
  params.delete("mark");

  return Option.some(params.size === 0 ? "" : `#${params.toString()}`);
};

const readMark = () => {
  const maybeHash = applyMark(Outbox.storage, location.hash);

  if (Option.isSome(maybeHash)) {
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search + maybeHash.value
    );
  }
};

const identity = (
  store: Outbox.StoragePort,
  before: Option.Option<Contract.Snapshot>,
  forkRequired: boolean
) => {
  if (Option.isSome(before)) {
    const previous = before.value;
    const saved = Contract.decodeIdentity(store.read(currentKey));

    const fork =
      forkRequired ||
      Option.exists(
        saved,
        (item) => item.id === previous.id && item.revision !== previous.revision
      );

    return {
      id: fork ? Effect.runSync(uuid) : previous.id,
      marked: previous.marked,
      revision: fork ? 1 : previous.revision + 1,
    };
  }

  return {
    id: Effect.runSync(uuid),
    marked: store.read(markKey) === "1",
    revision: 1,
  };
};

export const recorder = (
  store: Outbox.StoragePort,
  queue: ReturnType<typeof Outbox.make>
) => {
  let current = Contract.decode(store.read(currentKey));
  let opening = true;

  let changedElsewhere = false;

  // The shared slot may already contain the next game by the time we play.
  const onStorage = ({
    key,
    newValue,
  }: Pick<StorageEvent, "key" | "newValue">) => {
    if (key !== currentKey || Option.isNone(current)) {
      return;
    }

    const { id } = current.value;

    if (
      Option.exists(Contract.decodeIdentity(newValue), (item) => item.id === id)
    ) {
      changedElsewhere = true;
    }
  };

  const record = (save: Contract.Save, board: Board) => {
    const { game } = save;

    const before = Option.filter(
      current,
      (item) => item.game.seed === game.seed
    );

    const first = opening;
    opening = false;

    if (
      Option.isSome(before) &&
      before.value.game === game &&
      before.value.hasGivenUp === save.hasGivenUp
    ) {
      return;
    }

    const established = Option.isSome(before);

    if (
      first &&
      established &&
      Equal.equals(before.value.game, game) &&
      before.value.hasGivenUp === save.hasGivenUp
    ) {
      current = Option.some({ ...before.value, ...save });

      return;
    }

    const results =
      !first && established
        ? Option.some(observed(before.value, save, board))
        : Replay.reconstruct(board.fate, save);

    if (Option.isNone(results)) {
      return;
    }

    // An unchanged opening returned above. If the save and history disagree,
    // a reload must not revive the UUID of an already finished game.
    const snapshot = {
      ...identity(store, before, first || changedElsewhere),
      ...save,
      // A resumed run can include scores recorded by an older build.
      edition: established ? before.value.edition : Contract.edition,
      results: results.value,
    };

    changedElsewhere = false;
    current = Option.some(snapshot);
    store.write(currentKey, JSON.stringify(snapshot));

    if (
      Array.isReadonlyArrayEmpty(game.moves) &&
      save.hasGivenUp !== true &&
      !established
    ) {
      return;
    }

    queue.enqueue(snapshot);

    if (shouldSend(save, before)) {
      Effect.runFork(queue.drain);
    }
  };

  return { record, onStorage };
};

export const connect = () => {
  try {
    const queue = Outbox.make(Outbox.storage, Outbox.post);
    readMark();
    window.addEventListener("hashchange", readMark);
    const { record, onStorage } = recorder(Outbox.storage, queue);
    window.addEventListener("storage", onStorage);
    Effect.runFork(queue.watch);
    window.addEventListener("online", () => {
      Effect.runFork(queue.resume);
    });
    window.addEventListener("pagehide", () => {
      Effect.runFork(queue.drain);
    });

    return (save: Contract.Save, board: Board) => {
      try {
        record(save, board);
      } catch {
        // Recording must never interrupt the intent loop.
      }
    };
  } catch {
    return Function.constVoid;
  }
};
