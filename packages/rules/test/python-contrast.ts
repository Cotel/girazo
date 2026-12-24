import { Array } from "effect";

import { bestScore } from "./best-score.ts";
import { deals, edition } from "./python-deals.ts";

// `bun python-contrast.ts 0 2` checks the even half of the deals and `1 2`
// the odd one, to split the work between two processes.
const [part = 0, parts = 1] = Array.map(process.argv.slice(2), Number);

const own = Array.filter(deals, ({ seed }) => seed % parts === part);

const different = Array.filter(
  own,
  ({ best, order }) => bestScore(order, edition) !== best
);

process.stdout.write(
  `${own.length} deals, ${different.length} with a different best score${Array.join(
    Array.map(different, ({ seed }) => ` #${seed}`),
    ""
  )}\n`
);

process.exitCode = Array.isReadonlyArrayEmpty(different) ? 0 : 1;
