import * as Contract from "@girazo/history/contract";
import * as Courier from "@girazo/history/courier";
import { Effect, Layer } from "effect";

// Marked pure so the builds that do not record can leave it out.
export const layerFetch =
  /* @__PURE__ */
  Layer.succeed(Courier.Courier, {
    send: (snapshot) =>
      Effect.tryPromise((signal) =>
        fetch(Contract.path, {
          body: JSON.stringify(snapshot),
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          method: "POST",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal,
        })
      ).pipe(
        Effect.map(({ status }) => status),
        Effect.timeout("10 seconds"),
        Effect.option
      ),
  });
