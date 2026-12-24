import { describe } from "@effect/vitest";

import { checkEveryTarget } from "./turn-promises.ts";

describe("every turn ends, because", () => {
  checkEveryTarget("Current");
});
