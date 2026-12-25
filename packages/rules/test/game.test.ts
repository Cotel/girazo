import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Result } from "effect";

import * as Card from "../src/card.ts";
import type * as Fate from "../src/fate.ts";
import * as Game from "../src/game.ts";
import * as Move from "../src/move.ts";
import * as Round from "../src/round.ts";
import * as Run from "../src/run.ts";
import * as Shop from "../src/shop.ts";

const { cases } = Move.MoveSchema;

const endTurn = cases.EndTurn.make({});

const first = Card.IdSchema.make(0);

/** Unshuffled, and from before the shop: every deck comes out in order. */
const inOrder: Fate.Fate = {
  edition: "Current",
  hasShop: false,
  removalPricing: "Fixed",
  rewardShuffles: Array.replicate(["Wave", "Sun", "Moon"] as const, Run.ROUNDS),
  shuffles: Array.replicate(
    Array.makeBy(20, (index) => index),
    Run.ROUNDS
  ),
  starterDeck: Card.starterDeckWithFlower,
};

const play = (run: Run.Run, move: Move.Move) =>
  Result.map(Run.play(inOrder, run, move), (step) => step.run);

const endingWith = (run: Run.Run, points: number): Run.Run => ({
  ...run,
  round: { ...run.round, points, table: [], turn: Round.TURNS },
});

const finishWith = (run: Run.Run, points: number) =>
  Result.getOrThrow(play(endingWith(run, points), endTurn));

const winRound = (run: Run.Run) => finishWith(run, Run.goalOf(run));

const add = cases.AddCard.make({ kind: "Sun" });

const start = Run.start(inOrder);

// The second round deals the new cards first.
const withRewards = (kinds: readonly Card.Reward[]): Fate.Fate => ({
  ...inOrder,
  rewardShuffles: Array.replicate(kinds, Run.ROUNDS),
  shuffles: Array.map(inOrder.shuffles, (numbers) =>
    Array.map(numbers, (number) => (number >= 8 ? number - 100 : number))
  ),
});

// Turns everything but the Eyes, which then score 3 each turn: enough for 22.
const winFirst = (fate: Fate.Fate) => {
  const moves: Move.Move[] = [];

  const step = (move: Move.Move) => {
    moves.push(move);

    return Result.getOrThrow(Game.replay(fate, moves));
  };

  let run = Run.start(fate);

  while (Run.StageSchema.guards.Playing(run.stage)) {
    const { phase } = run.round;
    const [target = first] = Round.targets(run.round);

    const star = Array.findFirst(
      run.round.table,
      ({ kind, upright }) => upright && kind !== "Eye"
    );

    if (Round.PhaseSchema.guards.ChoosingFree(phase)) {
      run = step(cases.StraightenFree.make({ target }));
    } else if (Round.PhaseSchema.guards.Straightening(phase)) {
      run = step(cases.StopStraightening.make({}));
    } else {
      run = step(
        Option.match(star, {
          onNone: () => endTurn,
          onSome: ({ id }) => cases.Turn.make({ card: id }),
        })
      );
    }
  }

  return moves;
};

const secondRound = (kind: Card.Reward) => {
  const fate = withRewards([kind]);

  return { fate, moves: [...winFirst(fate), cases.AddCard.make({ kind })] };
};

describe("the eight rounds", () => {
  it("ask from 22 to 50, and an exact score is enough", () => {
    let run = start;

    const asked = [Run.goalOf(run)];

    while (!Run.StageSchema.guards.Won(run.stage)) {
      run = winRound(run);

      if (Run.StageSchema.guards.Choosing(run.stage)) {
        run = Result.getOrThrow(play(run, add));
        asked.push(Run.goalOf(run));
      }
    }

    assert.deepStrictEqual(asked, [22, 26, 30, 34, 38, 42, 46, 50]);
    assert.strictEqual(run.deck.length, 8 + 7);
    assert.isTrue(Result.isFailure(play(run, endTurn)));
  });

  it("end the game one point short", () => {
    const lost = finishWith(start, 21);

    assert.isTrue(Run.StageSchema.guards.Lost(lost.stage));
    assert.isTrue(Result.isFailure(play(lost, add)));
    assert.isTrue(Result.isFailure(play(lost, endTurn)));
  });

  it("start each round from zero with the whole deck", () => {
    const second = Result.getOrThrow(play(winRound(start), add));

    assert.strictEqual(second.number, 2);
    assert.strictEqual(second.round.points, 0);
    assert.strictEqual(second.round.turn, 1);
    assert.sameMembers(
      [
        ...Array.map(second.round.table, ({ kind }) => kind),
        ...second.round.drawPile,
      ],
      [...inOrder.starterDeck, "Sun"]
    );
  });
});

describe("between rounds, before the shop", () => {
  const choosing = winRound(start);

  it("adds only an offered card, or removes one copy", () => {
    assert.isTrue(
      Result.isFailure(play(choosing, cases.AddCard.make({ kind: "Rain" })))
    );

    const smaller = Result.getOrThrow(
      play(choosing, cases.RemoveCard.make({ kind: "Star" }))
    );

    assert.strictEqual(smaller.number, 2);
    assert.sameMembers(
      [...smaller.deck],
      ["Star", "Eye", "Eye", "Flower", "RedArrows", "Arch", "GreenArrows"]
    );
  });

  it("never removes a missing card, nor from a deck of 6", () => {
    const smallest = { ...choosing, deck: Array.take(choosing.deck, 6) };

    const refused = Array.map(
      [
        play(choosing, cases.RemoveCard.make({ kind: "Moon" })),
        play(smallest, cases.RemoveCard.make({ kind: "Star" })),
      ],
      Result.isFailure
    );

    assert.deepStrictEqual(refused, [true, true]);
    assert.isTrue(Result.isSuccess(play(smallest, add)));
  });

  it("sells nothing", () => {
    assert.isTrue(Result.isFailure(play(choosing, cases.RenewOffer.make({}))));
  });

  it("offers no choice in the middle of a round", () => {
    assert.isTrue(Result.isFailure(play(start, add)));
    assert.isTrue(
      Result.isFailure(play(start, cases.RemoveCard.make({ kind: "Star" })))
    );
  });
});

describe("luck", () => {
  it("offers Flower without duplicating it among the kinds", () => {
    assert.deepStrictEqual(Card.RewardSchema.literals, [
      ...Card.originalRewards,
      "Wind",
      "Spring",
      "Flower",
      "Top",
      "Scales",
      "Trident",
      "Key",
      "Spark",
      "Heron",
      "Broom",
      "Bubble",
      "RedArrows",
      "Arch",
      "GreenArrows",
      "Bell",
      "Lantern",
      "Yoyo",
      "Igloo",
    ]);
    assert.strictEqual(Card.KindSchema.literals.length, 32);
    assert.strictEqual(Array.dedupe(Card.KindSchema.literals).length, 32);
  });

  it.effect("keeps the rewards a game was dealt with", () =>
    Effect.gen(function* sameRewards() {
      const kindsWith = Effect.fnUntraced(function* offered(
        rewardCount?: Game.Game["rewardCount"]
      ) {
        const fates = yield* Effect.forEach(Array.range(1, 60), (seed) =>
          Game.castFate(
            rewardCount === undefined
              ? { moves: [], seed }
              : { moves: [], rewardCount, seed }
          )
        );

        return Array.dedupe(
          Array.flatten(Array.flatMap(fates, (f) => f.rewardShuffles))
        );
      });

      assert.sameMembers([...(yield* kindsWith())], [...Card.originalRewards]);
      assert.sameMembers(
        [...(yield* kindsWith(15))],
        [...Card.rewardsBeforeBubble]
      );
      assert.sameMembers(
        [...(yield* kindsWith(23))],
        [...Card.rewardsBeforeShop]
      );
      assert.sameMembers(
        [...(yield* kindsWith(26))],
        [...Card.rewardsBeforePassives]
      );
      assert.sameMembers(
        [...(yield* kindsWith(30))],
        [...Card.RewardSchema.literals]
      );
    })
  );

  it.effect(
    "raises the price of removing only in the games dealt with it",
    () =>
      Effect.gen(function* pricings() {
        const game = Game.start(5);
        const { removalPricing: _, ...unmarked } = game;

        // Nobody was dealt this one: the mark alone changes no older game.
        const forged = {
          ...game,
          rewardCount: Card.rewardsBeforePassives.length,
        } as const;

        const fates = yield* Effect.forEach(
          [game, unmarked, forged],
          Game.castFate
        );

        assert.deepStrictEqual(
          Array.map(fates, (fate) => fate.removalPricing),
          ["Rising", "Fixed", "Fixed"]
        );
      })
  );

  it.effect("gives the same game for the same seed", () =>
    Effect.gen(function* sameSeed() {
      const fate = yield* Run.castFate(7);
      const again = yield* Run.castFate(7);
      const other = yield* Run.castFate(8);

      assert.deepStrictEqual(fate, again);
      assert.notDeepEqual(fate, other);
    })
  );

  it.effect("offers three different cards and each reward about as often", () =>
    Effect.gen(function* fairOffers() {
      const fates = yield* Effect.forEach(Array.range(1, 400), (seed) =>
        Game.castFate(Game.start(seed))
      );

      const offers = Array.flatMap(fates, ({ rewardShuffles }) =>
        Array.map(rewardShuffles, Shop.firstOffer)
      );

      const isFair = Array.every(
        offers,
        (offer) => Array.dedupe(offer).length === 3
      );

      assert.isTrue(isFair);

      const kinds = Array.flatten(offers);
      const expected = kinds.length / Card.RewardSchema.literals.length;

      for (const kind of Card.RewardSchema.literals) {
        const times = Array.filter(kinds, (other) => other === kind).length;

        assert.closeTo(times, expected, expected * 0.15, kind);
      }
    })
  );

  it.effect("deals each card first about as often", () =>
    Effect.gen(function* fairDeals() {
      const fates = yield* Effect.forEach(Array.range(1, 4000), (seed) =>
        Run.castFate(seed)
      );

      const opening = Array.map(
        fates,
        (fate) => Run.start(fate).round.table[0]?.kind
      );

      const bows = Array.filter(opening, (kind) => kind === "Arch").length;

      assert.closeTo(bows, 4000 / 7, 90);
    })
  );
});

const undoMoves = (fate: Fate.Fate, moves: readonly Move.Move[]) =>
  Option.map(Game.undo(fate, { moves, seed: 1 }), ({ game }) => game.moves);

describe("undo", () => {
  it("takes back the last move, but not a finished turn", () => {
    const turned = cases.Turn.make({ card: first });

    assert.deepStrictEqual(undoMoves(inOrder, [turned]), Option.some([]));
    assert.deepStrictEqual(undoMoves(inOrder, []), Option.none());
    assert.deepStrictEqual(
      undoMoves(inOrder, [turned, endTurn]),
      Option.none()
    );
  });

  it("takes back a whole activation, with what it straightened", () => {
    // Deck in order: Star, Star, Eye; then Eye, Flower and Flame.
    const before = [
      ...Array.replicate(endTurn, 3),
      cases.Turn.make({ card: first }),
    ];

    const activation = [
      cases.Turn.make({ card: Card.IdSchema.make(5) }),
      cases.Straighten.make({ payWith: [], target: first }),
    ];

    assert.deepStrictEqual(
      undoMoves(inOrder, [...before, ...activation]),
      Option.some(before)
    );
  });

  describe("never reveals cards from the deck", () => {
    it("when choosing a card between rounds", () => {
      const { fate, moves } = secondRound("Cloud");
      const run = Result.getOrThrow(Game.replay(fate, moves));

      assert.strictEqual(run.number, 2);
      assert.strictEqual(run.round.table[0]?.kind, "Cloud");
      assert.deepStrictEqual(undoMoves(fate, moves), Option.none());
    });

    it("after Cloud, though later moves can be undone", () => {
      const { fate, moves } = secondRound("Cloud");

      const drawn = [
        ...moves,
        cases.Turn.make({ card: Card.IdSchema.make(1) }),
        cases.DrawCard.make({ card: first }),
      ];

      const after = [
        ...drawn,
        cases.Turn.make({ card: Card.IdSchema.make(2) }),
      ];

      assert.isTrue(Result.isSuccess(Game.replay(fate, after)));
      assert.deepStrictEqual(undoMoves(fate, after), Option.some(drawn));
      assert.deepStrictEqual(undoMoves(fate, drawn), Option.none());
    });

    it.each(["Rain", "Bubble"] as const)("after %s", (kind) => {
      const { fate, moves } = secondRound(kind);

      const before = [
        ...moves,
        cases.Turn.make({ card: Card.IdSchema.make(1) }),
      ];

      const drawn = [...before, cases.Turn.make({ card: first })];

      assert.isTrue(Result.isSuccess(Game.replay(fate, drawn)));
      assert.deepStrictEqual(undoMoves(fate, drawn), Option.none());
      assert.isTrue(Option.isSome(undoMoves(fate, before)));
    });
  });
});

describe("a saved game", () => {
  // Bow is dealt first, then both Stars.
  const bowFirst: Fate.Fate = {
    ...inOrder,
    shuffles: Array.map(inOrder.shuffles, (numbers) =>
      Array.map(numbers, (number) => (number === 6 ? -1 : number))
    ),
  };

  it("keeps the points and the table of a Bow paid with cards", () => {
    const [star, other] = [Card.IdSchema.make(1), Card.IdSchema.make(2)];

    const paid = [
      cases.Turn.make({ card: star }),
      cases.Turn.make({ card: first }),
      cases.Straighten.make({ payWith: [other], target: star }),
      cases.Turn.make({ card: star }),
    ];

    const { round } = Result.getOrThrow(Game.replay(bowFirst, paid));

    assert.strictEqual(round.table[0]?.kind, "Arch");
    assert.strictEqual(round.points, 6);
    assert.strictEqual(round.price, 2);
    assert.isTrue(Array.every(round.table, ({ upright }) => !upright));
    assert.deepStrictEqual(
      undoMoves(bowFirst, paid),
      Option.some(Array.take(paid, 3))
    );
  });

  // Spider is dealt first in the second round, before both Stars.
  it("keeps the ice Spider put on before there were locks", () => {
    const { fate: today, moves } = secondRound("Spider");
    const fate: Fate.Fate = { ...today, edition: "WithLocks" };
    const star = Card.IdSchema.make(1);

    const spidered = [
      ...moves,
      cases.Turn.make({ card: star }),
      cases.Turn.make({ card: first }),
      cases.Aim.make({ target: star }),
    ];

    const starAfter = (movesBeforeLocks: number) => {
      const { round } = Result.getOrThrow(
        Game.replay(fate, spidered, { movesBeforeLocks })
      );

      return Option.map(
        Round.findCard(round, star),
        ({ isLocked, maybeFreeze }) => ({
          isFrozen: Option.isSome(maybeFreeze),
          isLocked,
        })
      );
    };

    assert.deepStrictEqual(
      starAfter(spidered.length),
      Option.some({ isFrozen: true, isLocked: false })
    );
    assert.deepStrictEqual(
      starAfter(0),
      Option.some({ isFrozen: false, isLocked: true })
    );
  });

  // Rain is dealt first in the second round, before both Stars.
  it("keeps what Rain straightened, and pours from then on", () => {
    const { fate, moves } = secondRound("Rain");
    const star = Card.IdSchema.make(1);

    const rained = [
      ...moves,
      cases.Turn.make({ card: star }),
      cases.Turn.make({ card: first }),
      cases.Straighten.make({ payWith: [], target: star }),
    ];

    const { round } = Result.getOrThrow(
      Game.replay(fate, rained, { movesBeforeBubble: rained.length })
    );

    assert.strictEqual(round.price, 2);
    assert.strictEqual(round.table.length, 4);
    assert.strictEqual(round.edition, "Current");
    assert.isTrue(Result.isFailure(Game.replay(fate, rained)));
  });

  it("goes on with the rules it was dealt with, in every round", () => {
    const { fate: today, moves } = secondRound("Spider");
    const star = Card.IdSchema.make(1);

    const spidered = [
      ...moves,
      cases.Turn.make({ card: first }),
      cases.Aim.make({ target: star }),
    ];

    const lockedIn = (edition: Round.Edition) => {
      const { round } = Result.getOrThrow(
        Game.replay({ ...today, edition }, spidered)
      );

      return Option.exists(
        Round.findCard(round, star),
        ({ isLocked }) => isLocked
      );
    };

    assert.isTrue(lockedIn("WithLocks"));
    assert.isFalse(lockedIn("Current"));
  });

  it.effect("a game that does not say its first deck keeps its 8 cards", () =>
    Effect.gen(function* firstDecks() {
      const { starterCount: _, topCounts: __, ...older } = Game.start(7);

      const seen = yield* Effect.forEach(
        [
          older,
          // Nobody was dealt this one: the mark of Top alone changes nothing.
          { ...older, topCounts: "Itself" as const },
          Game.start(7),
          Game.start(7, Card.starterDeckWithFlower.length),
        ],
        Effect.fnUntraced(function* decks(game) {
          const fate = yield* Game.castFate(game);

          return [fate.edition, Run.start(fate).deck, fate.shuffles];
        })
      );

      const { shuffles } = yield* Game.castFate(older);

      assert.deepStrictEqual(seen, [
        ["BeforeReturns", Card.starterDeckWithFlower, shuffles],
        ["BeforeReturns", Card.starterDeckWithFlower, shuffles],
        ["Current", Card.starterDeck, shuffles],
        ["Current", Card.starterDeckWithFlower, shuffles],
      ]);
    })
  );

  it.effect(
    "a game that does not say what Top counts keeps the older one",
    () =>
      Effect.gen(function* olderTop() {
        const { topCounts: _, ...older } = Game.start(7);
        const fate = yield* Game.castFate(older);
        const today = yield* Game.castFate(Game.start(7));

        assert.deepStrictEqual(fate, { ...today, edition: "BeforeTopItself" });
      })
  );

  it.effect.each([
    { edition: "Current", rewardCount: 30 },
    { edition: "WithLocks", rewardCount: 26 },
    { edition: "WithLocks", rewardCount: 15 },
  ] as const)(
    "with $rewardCount rewards goes on under $edition",
    ({ edition, rewardCount }) =>
      Effect.gen(function* datedRules() {
        const fate = yield* Game.castFate({ ...Game.start(7), rewardCount });

        assert.strictEqual(fate.edition, edition);
      })
  );

  it("plays with the rules of its deal what replaces an undone move", () => {
    const moves = Array.map([0, 1, 2], (card) =>
      cases.Turn.make({ card: Card.IdSchema.make(card) })
    );

    const undone = Option.getOrThrow(
      Game.undo(inOrder, {
        moves,
        movesBeforeBubble: 3,
        movesBeforeLocks: 3,
        seed: 1,
      })
    );

    assert.strictEqual(undone.game.movesBeforeBubble, 2);

    assert.strictEqual(undone.game.movesBeforeLocks, 2);
    assert.strictEqual(undone.run.round.edition, "Current");
  });

  it("may say Bow stopped where it can no longer choose", () => {
    const stopped = [
      cases.Turn.make({ card: first }),
      cases.StopStraightening.make({}),
    ];

    assert.isTrue(Result.isSuccess(Game.replay(bowFirst, stopped)));
  });

  it("does not replay with an illegal move", () => {
    const move = cases.Turn.make({ card: first });

    assert.isTrue(Result.isSuccess(Game.replay(inOrder, [move])));
    assert.isTrue(Result.isFailure(Game.replay(inOrder, [move, move])));
  });
});
