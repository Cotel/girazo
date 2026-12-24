import { assert, describe, it } from "@effect/vitest";
import * as Contract from "@girazo/history/contract";
import { Effect, Schema } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import * as D1 from "../src/d1/layer.ts";
import * as Receive from "../src/receive.ts";
import * as Sqlite from "./sqlite.ts";
import * as StorageContract from "./storage-contract.ts";

const valid = JSON.stringify(StorageContract.snapshot(1, 1));

const decodeRow = Schema.decodeUnknownSync(
  Schema.Struct({ snapshot: Schema.String })
);

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request(`https://girazo.test${Contract.path}`, {
    body,
    headers: {
      "content-length": `${body.length}`,
      "content-type": "application/json",
      ...headers,
    },
    method: "POST",
  });

const answerTo = (request: Request) =>
  Receive.receive.pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(request)
    ),
    Effect.map((response) => HttpServerResponse.toWeb(response))
  );

const statusOf = (request: Request) =>
  Effect.map(answerTo(request), (response) => response.status);

describe("the public endpoint", () => {
  it.effect("stores a valid game and answers without a body", () =>
    Effect.gen(function* store() {
      const database = yield* Sqlite.open;

      const response = yield* answerTo(post(valid)).pipe(
        Effect.provide(D1.layer(Sqlite.client(database)))
      );

      assert.strictEqual(response.status, 204);
      assert.isNull(response.body);

      const { snapshot } = decodeRow(
        database.prepare("SELECT snapshot FROM games").get()
      );

      assert.deepStrictEqual(Contract.decode(snapshot), Contract.decode(valid));
    })
  );

  it.effect("refuses anything else and stores nothing", () =>
    Effect.gen(function* refuse() {
      const database = yield* Sqlite.open;

      const answers = yield* Effect.all({
        otherPath: statusOf(new Request("https://girazo.test/api/other")),
        reading: statusOf(new Request(`https://girazo.test${Contract.path}`)),
        tooLong: statusOf(
          post(valid, { "content-length": `${Contract.maxBytes + 1}` })
        ),
        compressed: statusOf(post(valid, { "content-encoding": "gzip" })),
        otherType: statusOf(post(valid, { "content-type": "text/plain" })),
        malformed: statusOf(post("{}")),
      }).pipe(Effect.provide(D1.layer(Sqlite.client(database))));

      assert.deepStrictEqual(answers, {
        otherPath: 404,
        reading: 404,
        tooLong: 413,
        compressed: 413,
        otherType: 415,
        malformed: 400,
      });
      assert.deepStrictEqual(
        database.prepare("SELECT id FROM games").all(),
        []
      );
    })
  );

  it.effect("asks to try again later when the store fails", () =>
    Effect.gen(function* fail() {
      const database = yield* Sqlite.open;
      database.exec("DROP TABLE games");

      const status = yield* statusOf(post(valid)).pipe(
        Effect.provide(D1.layer(Sqlite.client(database)))
      );

      assert.strictEqual(status, 503);
    })
  );
});
