import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { bestTurn } from "./best-turn.ts";
import { simulated } from "./simulator-turns.ts";

// Una muestra en cada commit; los 800 con `bun run test:simulator`.
describe("turnos al azar con las 18 cartas", () => {
  it("dan el mismo máximo y las mismas mesas que el simulador", () => {
    for (const { expected, index, round } of Array.take(simulated, 150)) {
      assert.deepStrictEqual(bestTurn(round), expected, `turno ${index}`);
    }
  }, 30_000);
});
