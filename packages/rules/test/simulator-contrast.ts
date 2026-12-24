import { Array, Equal, pipe } from "effect";

import { bestTurn } from "./best-turn.ts";
import { simulated, simulatedWithLocks } from "./simulator-turns.ts";

const heavy = [527, 945];
const runsHeavy = process.argv[2] === "heavy";

const isWithLocks = process.argv[4] === "locks";

// The normal check runs even and odd turns in parallel. "locks" as the third
// argument checks the turns with 28 cards instead of the older ones.
const [part = 0, parts = 1] = runsHeavy
  ? []
  : Array.map(process.argv.slice(2), Number);

if (!runsHeavy && !isWithLocks && part === 0) {
  const skipped = pipe(heavy, Array.map(String), Array.join(" and #"));

  process.stdout.write(
    `Skipped turns #${skipped}. Run bun run test:simulator:heavy to compare them.\n`
  );
}

const own = isWithLocks
  ? Array.filter(simulatedWithLocks, ({ index }) => index % parts === part)
  : Array.filter(
      simulated,
      ({ index }) =>
        index % parts === part && Array.contains(heavy, index) === runsHeavy
    );

const different = Array.filter(
  runsHeavy ? Array.reverse(own) : own,
  ({ expected, round, index }) => {
    if (runsHeavy) {
      process.stdout.write(
        `Checking #${index} (${expected.situations} positions)\n`
      );
    }

    return !Equal.equals(bestTurn(round), expected);
  }
);

process.stdout.write(
  `${own.length} turns, ${different.length} different${Array.join(
    Array.map(different, ({ index }) => ` #${index}`),
    ""
  )}\n`
);

process.exitCode = Array.isReadonlyArrayEmpty(different) ? 0 : 1;
