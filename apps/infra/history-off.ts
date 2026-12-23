import { Effect } from "effect";

export const install = Effect.succeed({
  env: {},
  logpush: false,
  main: null,
  sources: [],
});
