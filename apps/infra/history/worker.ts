import type * as Cloudflare from "@cloudflare/workers-types";
import { Effect, Option } from "effect";

import * as Contract from "./contract.ts";
import * as Database from "./database.ts";

const receive = Effect.fn("History.receive")(function* receive(
  request: Request
) {
  const size = Number(request.headers.get("content-length"));

  if (
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > Contract.maxBytes ||
    request.headers.has("content-encoding")
  ) {
    return 413;
  }

  if (request.headers.get("content-type") !== "application/json") {
    return 415;
  }

  const body = yield* Effect.tryPromise(() => request.text());
  const maybeSnapshot = Contract.decode(body);

  if (Option.isNone(maybeSnapshot)) {
    return 400;
  }

  const history = yield* Database.History;
  yield* history.record(maybeSnapshot.value);

  return 204;
});

export default {
  async fetch(
    request: Request,
    env: { readonly HISTORY: Cloudflare.D1Database }
  ) {
    if (
      new URL(request.url).pathname !== Contract.path ||
      request.method !== "POST"
    ) {
      return new Response(null, { status: 404 });
    }

    const status = await Effect.runPromise(
      receive(request).pipe(
        Effect.provide(Database.layerD1(env.HISTORY)),
        Effect.orElseSucceed(() => 503)
      )
    );

    return new Response(null, { status });
  },
};
