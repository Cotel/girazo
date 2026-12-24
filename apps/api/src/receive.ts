import * as Contract from "@girazo/history/contract";
import { Effect, Option } from "effect";
import { Headers, HttpServerRequest, HttpServerResponse } from "effect/http";

import * as History from "./history.ts";

const statusOf = Effect.fn("History.receive")(function* receiveGame(
  request: HttpServerRequest.HttpServerRequest
) {
  if (request.url !== Contract.path || request.method !== "POST") {
    return 404;
  }

  const size = Number(request.headers["content-length"]);

  if (
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > Contract.maxBytes ||
    Headers.has(request.headers, "content-encoding")
  ) {
    return 413;
  }

  if (request.headers["content-type"] !== "application/json") {
    return 415;
  }

  const body = yield* request.text;
  const maybeSnapshot = Contract.decode(body);

  if (Option.isNone(maybeSnapshot)) {
    return 400;
  }

  const history = yield* History.History;
  yield* history.record(maybeSnapshot.value);

  return 204;
});

export const receive = HttpServerRequest.HttpServerRequest.pipe(
  Effect.flatMap(statusOf),
  Effect.orElseSucceed(() => 503),
  Effect.map((status) => HttpServerResponse.empty({ status }))
);
