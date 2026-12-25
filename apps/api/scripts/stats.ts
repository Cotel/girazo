import * as FileSystem from "node:fs";

import * as Contract from "@girazo/history/contract";
import * as Report from "@girazo/history/report";
import { Array, Option, pipe, Schema } from "effect";

const decode = Schema.decodeUnknownSync(
  Schema.fromJsonString(Report.RowSchema)
);

const [file, group = "all", wanted = Contract.edition] = process.argv.slice(2);
const edition = Number(wanted);

if (
  file === undefined ||
  !["all", "marked", "unmarked"].includes(group) ||
  !Schema.is(Report.EditionSchema)(edition)
) {
  const editions = pipe(
    Report.EditionSchema.literals,
    Array.map(String),
    Array.join("|")
  );

  throw new Error(
    `bun run history:stats <archivo.jsonl> [all|marked|unmarked] [${editions}]`
  );
}

const lines = FileSystem.readFileSync(file, "utf-8").split("\n");

const games = pipe(
  lines,
  Array.filter((line) => line.trim() !== ""),
  Array.map((line) => decode(line)),
  Array.filter(
    (item) =>
      group === "all" ||
      ("marked" in item && item.marked === (group === "marked"))
  )
);

const { verified, invalid, otherEdition, legacy } = Report.classify(
  games,
  edition
);

const rounds = Array.flatMap(verified, (game) => game.results.rounds);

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
    meanSurplus: Report.mean(Array.map(completed, (round) => round.surplus)),
    shop: Report.shopping(played),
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

      return {
        turn: turn + 1,
        count: scores.length,
        meanPoints: Report.mean(scores),
      };
    }),
  };
});

process.stdout.write(
  `${JSON.stringify({ edition, verified: verified.length, invalid, otherEdition, legacy, cards: Report.cards(rounds), shop: Report.shopping(rounds), byRound }, null, 2)}\n`
);
