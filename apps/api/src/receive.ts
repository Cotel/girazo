import * as Contract from "@girazo/history/contract";
import { Effect, Option } from "effect";

import * as History from "./history.ts";

const statusOf = Effect.fn("History.receive")(function* receiveGame(
  request: Request
) {
  if (
    new URL(request.url).pathname !== Contract.path ||
    request.method !== "POST"
  ) {
    return 404;
  }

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

  const history = yield* History.History;
  yield* history.record(maybeSnapshot.value);

  return 204;
});

export const receive = (request: Request) =>
  statusOf(request).pipe(
    Effect.orElseSucceed(() => 503),
    Effect.map((status) => new Response(null, { status }))
  );
