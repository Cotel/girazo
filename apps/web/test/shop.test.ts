import * as FileSystem from "node:fs";

import { assert, describe, it } from "@effect/vitest";
import type * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option, Schema } from "effect";

import * as Change from "../src/change.ts";
import * as Session from "../src/session.ts";

const { cases } = Move.MoveSchema;

const add = (kind: Card.Reward) => cases.AddCard.make({ kind });

const remove = (kind: Card.Kind) => cases.RemoveCard.make({ kind });

const renew = cases.RenewOffer.make({});

const skip = cases.SkipCard.make({});

const read = (name: string) =>
  FileSystem.readFileSync(
    new URL(`fixtures/${name}.json`, import.meta.url),
    "utf-8"
  );

const stored = Schema.fromJsonString(Session.SaveSchema);

const reload = Effect.fn("reload")(function* reload(session: Session.Session) {
  const text = yield* Schema.encodeEffect(stored)(Session.toSave(session));
  const save = yield* Schema.decodeEffect(stored)(text);

  return yield* Session.resume(Option.some(save));
});

const buy = (session: Session.Session, move: Move.Move) =>
  Option.getOrThrow(Session.play(session, move)).session;

const refuses = (session: Session.Session, move: Move.Move) =>
  Option.isNone(Session.play(session, move));

const undo = (session: Session.Session) =>
  Option.getOrThrow(Session.undo(session));

const moneyOf = ({ run }: Session.Session) =>
  Run.StageSchema.guards.Shopping(run.stage)
    ? Run.moneyOf(run, run.stage.shop)
    : -1;

const SeenSchema = Schema.Struct({
  deck: Schema.Array(Schema.String),
  number: Schema.Int,
  points: Schema.Int,
  stage: Run.StageSchema,
  table: Schema.Array(Schema.String),
});

/**
 * Saved by the code before the shop, with a choice pending in round 3. What
 * follows each choice was written down by that same code.
 */
const GamesSchema = Schema.fromJsonString(
  Schema.Record(
    Schema.Literals(["twelve", "fifteen", "twenty-three"]),
    Schema.Struct({
      added: SeenSchema,
      offers: Schema.Array(Schema.Array(Schema.String)),
      pending: SeenSchema,
      removed: SeenSchema,
      save: Session.SaveSchema,
      turns: Schema.Array(Schema.Int),
    })
  )
);

const seen = ({ run }: Session.Session): typeof SeenSchema.Type => ({
  deck: run.deck,
  number: run.number,
  points: run.round.points,
  stage: run.stage,
  table: Array.map(run.round.table, ({ kind }) => kind),
});

/** Round 3 passed with 29 points to spare, offering Scales, RedArrows, Moon. */
const openShop = Effect.gen(function* openShop() {
  const save = yield* Schema.decodeEffect(stored)(read("shop-game"));

  return yield* Session.resume(Option.some(save));
});

describe("the shop in a real game", () => {
  it.effect("reloads the same after each purchase, and into the round", () =>
    Effect.gen(function* everyStep() {
      let session = yield* openShop;
      const money = [moneyOf(session)];

      for (const move of [renew, remove("Star")]) {
        session = buy(session, move);
        money.push(moneyOf(session));
        const reloaded = yield* reload(session);
        assert.deepStrictEqual(reloaded, session);
      }

      const [taken] = Run.offerOf(session.run.stage);
      const next = buy(session, add(taken ?? "Moon"));
      const reloadedNext = yield* reload(next);

      assert.deepStrictEqual(money, [29, 21, 1]);
      assert.strictEqual(next.run.number, 4);
      assert.deepStrictEqual(reloadedNext, next);
    })
  );

  it.effect("undoing a removal gives the card and the money back", () =>
    Effect.gen(function* undoRemoval() {
      const session = yield* openShop;
      const undone = undo(buy(session, remove("Star")));
      const reloaded = yield* reload(undone);

      assert.deepStrictEqual(undone.run, session.run);
      assert.deepStrictEqual(reloaded, undone);
      assert.isFalse(refuses(undone, remove("Eye")));
    })
  );

  it.effect("what has been seen cannot be undone", () =>
    Effect.gen(function* finalMoves() {
      const session = yield* openShop;
      const renewed = buy(session, renew);
      const removedBefore = buy(buy(session, remove("Star")), renew);

      assert.isTrue(Option.isNone(Session.undo(session)));
      assert.isTrue(Option.isNone(Session.undo(renewed)));
      assert.isTrue(Option.isNone(Session.undo(removedBefore)));
      assert.isTrue(Option.isNone(Session.undo(buy(session, add("Moon")))));
      assert.deepStrictEqual(
        undo(buy(renewed, remove("Star"))).run,
        renewed.run
      );
    })
  );

  it.effect("only other cards count as a new offer", () =>
    Effect.gen(function* newOffers() {
      const session = yield* openShop;
      const renewed = buy(session, renew);
      const removed = buy(renewed, remove("Star"));

      assert.isTrue(Change.isNewOffer(session.run, renewed.run));
      assert.isFalse(Change.isNewOffer(renewed.run, removed.run));
      assert.isFalse(Change.isNewOffer(removed.run, undo(removed).run));
    })
  );

  it.effect("keeps the points of the round while shopping", () =>
    Effect.gen(function* pointsWhileShopping() {
      const session = yield* openShop;
      const points = Session.pointsByTurn(session);
      const bought = buy(buy(session, renew), remove("Star"));

      assert.strictEqual(points.length, 4);
      assert.deepStrictEqual(Session.pointsByTurn(bought), points);
      assert.deepStrictEqual(
        Session.pointsByTurn(
          buy(bought, add(Run.offerOf(bought.run.stage)[0] ?? "Moon"))
        ),
        []
      );
    })
  );
});

/** Dealt at 20 a removal, and with two of them paid. */
const readFixedPrice = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      game: Session.SaveSchema.fields.game,
      midShop: Schema.Struct({ moves: Schema.Int }),
    })
  )
);

/** What the removal just bought gives back. */
const refundOf = (session: Session.Session) =>
  moneyOf(undo(session)) - moneyOf(session);

describe("the price of removing", () => {
  it.effect("goes back with the card, in either kind of game", () =>
    Effect.gen(function* undoneRemoval() {
      const { game, midShop } = yield* readFixedPrice(
        read("game-before-rising-price")
      );

      const moves = Array.take(game.moves, midShop.moves);

      const second = (rising: Partial<typeof game>) =>
        Session.resume(Option.some({ game: { ...game, moves, ...rising } }));

      const fixed = yield* second({});
      const rising = yield* second({ removalPricing: "Rising" });

      for (const [session, price] of [
        [fixed, 20],
        [rising, 16],
      ] as const) {
        const undone = undo(session);
        const reloaded = yield* reload(undone);

        assert.strictEqual(refundOf(session), price);
        assert.strictEqual(undone.run.removals, 1);
        assert.deepStrictEqual(reloaded, undone);
        assert.strictEqual(refundOf(buy(reloaded, remove("Eye"))), price);
      }
    })
  );
});

/** A new game that gets to its first shop by tilting cards and little else. */
const openNewShop = Effect.gen(function* openNewShop() {
  const save = yield* Schema.decodeEffect(stored)(read("new-shop-game"));

  return yield* Session.resume(Option.some(save));
});

describe("leaving the shop without a card", () => {
  it.effect("is saved, reloads the same and cannot be undone", () =>
    Effect.gen(function* leaves() {
      const shop = yield* openNewShop;
      const bought = buy(shop, remove("Star"));

      for (const before of [shop, bought]) {
        const next = buy(before, skip);
        const reloaded = yield* reload(next);

        assert.strictEqual(next.run.number, before.run.number + 1);
        assert.deepStrictEqual(next.run.deck, before.run.deck);
        assert.deepStrictEqual(reloaded, next);
        assert.isTrue(Option.isNone(Session.undo(next)));
        assert.deepStrictEqual(Session.pointsByTurn(next), []);
      }
    })
  );

  it.effect("is not for the games dealt before, nor in their saves", () =>
    Effect.gen(function* olderShop() {
      const shop = yield* openShop;

      assert.isTrue(refuses(shop, skip));

      const { game } = Session.toSave(shop);

      const forged = yield* Session.resume(
        Option.some({ game: { ...game, moves: [...game.moves, skip] } })
      );

      assert.deepStrictEqual(forged.game.moves, []);
    })
  );
});

describe("the games saved before the shop", () => {
  it.effect("still choose between a card or one less, for free", () =>
    Effect.gen(function* olderGames() {
      const games = yield* Schema.decodeEffect(GamesSchema)(
        read("games-before-shop")
      );

      for (const game of Object.values(games)) {
        const session = yield* Session.resume(Option.some(game.save));
        const [first] = Run.offerOf(session.run.stage);
        const added = buy(session, add(first ?? "Moon"));
        const removed = buy(session, remove("Eye"));

        assert.deepStrictEqual(seen(session), game.pending);
        assert.deepStrictEqual(Session.pointsByTurn(session), game.turns);
        assert.deepStrictEqual(
          Array.map(session.fate.rewardShuffles, (kinds) => kinds.slice(0, 3)),
          game.offers
        );
        assert.deepStrictEqual(seen(added), game.added);
        assert.deepStrictEqual(seen(removed), game.removed);
        assert.isTrue(refuses(session, renew));
        assert.isTrue(refuses(session, skip));
        assert.isTrue(Option.isNone(Session.undo(added)));
        assert.isTrue(Option.isNone(Session.undo(removed)));

        for (const later of [session, added, removed]) {
          const { run } = yield* reload(later);
          assert.deepStrictEqual(run, later.run);
        }
      }
    })
  );
});
