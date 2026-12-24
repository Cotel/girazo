import { describe } from "@effect/vitest";

import { checkEveryCard } from "./turn-promises.ts";

describe("every turn of a game with locks ends, because", () => {
  checkEveryCard("WithLocks");
});
