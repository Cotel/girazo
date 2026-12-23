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
]);

const update = (
  snapshot: Contract.Snapshot,
  save: Contract.Save,
  { run }: Board
): Contract.Results => {
  const { rounds } = snapshot.results;
  const previous = rounds.at(-1);
  const move = Array.last(save.game.moves);

  if (!previous) {
    return snapshot.results;
  }

  if (save.hasGivenUp === true) {
    return { ...snapshot.results, ending: "GaveUp" };
  }

  const advances = save.game.moves.length > snapshot.game.moves.length;
  const turns = Array.filter(previous.turns, (turn) => turn.complete);

  if (advances && Option.isSome(move)) {
    if (Move.MoveSchema.guards.EndTurn(move.value)) {
      turns.push({
        complete: true,
        points: run.round.points,
        price: previous.turns.at(-1)?.price ?? 1,
      });
    } else if (checkpoint(move.value)) {
      return Replay.results(run, {
        gaveUp: false,
        rounds: [
          ...Array.dropRight(rounds, 1),
          Replay.choice(previous, move.value),
        ],
        turns: [],
      });
    }
  }

  return Replay.results(run, {
    gaveUp: false,
    rounds: Array.dropRight(rounds, 1),
    turns,
  });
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

export const recorder = (
  store: Outbox.StoragePort,
  queue: ReturnType<typeof Outbox.make>,
  hash: string
) => {
  const mark = new URLSearchParams(hash.slice(1)).get("mark");

  if (mark === "1" || mark === "0") {
    store.write(markKey, mark);
  }

  let current = Contract.decode(store.read(currentKey));
  let opening = true;

  return (save: Contract.Save, board: Board) => {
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
        ? Option.some(update(before.value, save, board))
        : Replay.reconstruct(board.fate, save);

    if (Option.isNone(results)) {
      return;
    }

    const identity = established
      ? {
          id: before.value.id,
          marked: before.value.marked,
          revision: before.value.revision + 1,
        }
      : {
          id: Effect.runSync(uuid),
          marked: store.read(markKey) === "1",
          revision: 1,
        };

    const snapshot = {
      ...identity,
      ...save,
      // A resumed run can include scores recorded by an older build.
      edition: established ? before.value.edition : Contract.edition,
      results: results.value,
    };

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
};

export const connect = () => {
  try {
    const queue = Outbox.make(Outbox.storage, Outbox.post);
    const record = recorder(Outbox.storage, queue, location.hash);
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
