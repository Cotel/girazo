import { describe } from "@effect/vitest";

import { checkEveryTarget } from "./turn-promises.ts";

describe("every turn of a game with locks ends, because", () => {
  checkEveryTarget("WithLocks");
});
