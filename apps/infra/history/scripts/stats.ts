import * as FileSystem from "node:fs";

import * as Card from "@girazo/rules/card";
import { Array, Option, pipe, Schema } from "effect";

import * as Contract from "../contract.ts";

const decode = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      ...Contract.SnapshotSchema.fields,
      verification: Schema.Literals(["Verified", "OtherEdition"]),
    })
  )
);

const [file, group = "all"] = process.argv.slice(2);

if (file === undefined || !["all", "marked", "unmarked"].includes(group)) {
  throw new Error(
    "bun run history:stats <archivo.jsonl> [all|marked|unmarked]"
  );
}

const lines = FileSystem.readFileSync(file, "utf-8").split("\n");

const games = pipe(
  lines,
  Array.filter((line) => line.trim() !== ""),
  Array.map((line) => decode(line)),
  Array.filter(
    (item) => group === "all" || item.marked === (group === "marked")
  )
);

const verified = Array.filter(
  games,
  (game) => game.verification === "Verified"
);

const rounds = Array.flatMap(verified, (game) => game.results.rounds);

const mean = (values: readonly number[]) =>
  Array.isReadonlyArrayEmpty(values)
    ? null
    : Number(
        (
          Array.reduce(values, 0, (total, n) => total + n) / values.length
        ).toFixed(2)
      );

const cards = Array.map(Card.KindSchema.literals, (kind) => ({
  card: kind,
  offered: Array.filter(rounds, (round) => Array.contains(round.offer, kind))
    .length,
  picked: Array.filter(rounds, (round) => round.added === kind).length,
  removed: Array.filter(rounds, (round) => round.removed === kind).length,
}));

const byRound = Array.makeBy(8, (index) => {
  const played = Array.getSomes(
    Array.map(verified, (game) => Array.get(game.results.rounds, index))
  );

  const ended = Array.filter(
    verified,
    (game) => game.results.rounds.length === index + 1
  );

  const completed = Array.filter(
    played,
    (round) => round.turns.length === 4 && round.turns[3]?.complete === true
  );

  const count = (ending: Contract.Results["ending"]) =>
    Array.filter(ended, (game) => game.results.ending === ending).length;

  return {
    round: index + 1,
    played: played.length,
    lost: count("Lost"),
    gaveUp: count("GaveUp"),
    incomplete: count("Incomplete"),
    won: count("Won"),
    meanSurplus: mean(Array.map(completed, (round) => round.surplus)),
    turns: Array.makeBy(4, (turn) => {
      const scores = pipe(
        played,
        Array.map((round) =>
          Option.gen(function* score() {
            const current = yield* Array.get(round.turns, turn);
            yield* Option.liftPredicate(current, (item) => item.complete);

            return current.points - (round.turns[turn - 1]?.points ?? 0);
          })
        ),
        Array.getSomes
      );

      return { turn: turn + 1, count: scores.length, meanPoints: mean(scores) };
    }),
  };
});

process.stdout.write(
  `${JSON.stringify({ verified: verified.length, otherEdition: games.length - verified.length, cards, byRound }, null, 2)}\n`
);
