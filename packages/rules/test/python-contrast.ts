import { Array } from "effect";

import { bestScore } from "./best-score.ts";
import { deals } from "./python-deals.ts";

// Compara los 300 repartos. `bun python-contrast.ts 0 2` hace la mitad par y
// `1 2` la impar, para repartirlo entre dos procesos.
const [part = 0, parts = 1] = Array.map(process.argv.slice(2), Number);

const own = Array.filter(deals, ({ seed }) => seed % parts === part);

const different = Array.filter(
  own,
  ({ best, order }) => bestScore(order) !== best
);

process.stdout.write(
  `${own.length} repartos, ${different.length} con otro máximo${Array.join(
    Array.map(different, ({ seed }) => ` #${seed}`),
    ""
  )}\n`
);

process.exitCode = Array.isReadonlyArrayEmpty(different) ? 0 : 1;
