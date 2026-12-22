import { Array, Equal } from "effect";

import { bestTurn } from "./best-turn.ts";
import { simulated } from "./simulator-turns.ts";

// `bun simulator-contrast.ts 0 2` checks the even turns and `1 2` the odd ones.
const [part = 0, parts = 1] = Array.map(process.argv.slice(2), Number);

const own = Array.filter(simulated, ({ index }) => index % parts === part);

const different = Array.filter(
  own,
  ({ expected, round }) => !Equal.equals(bestTurn(round), expected)
);

process.stdout.write(
  `${own.length} turns, ${different.length} different${Array.join(
    Array.map(different, ({ index }) => ` #${index}`),
    ""
  )}\n`
);

process.exitCode = Array.isReadonlyArrayEmpty(different) ? 0 : 1;
