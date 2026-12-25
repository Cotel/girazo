import { Array, Option, Result, Schema } from "effect";

import * as Card from "./card.ts";
import type * as Fate from "./fate.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";
import * as Run from "./run.ts";

export const GameSchema = Schema.Struct({
  /** Only the moves already played before the scoring change keep their old effects. */
  historicalMoves: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
  ),
  moves: Schema.Array(Move.MoveSchema),
  /** The moves already played before Bubble came in keep the old Rain, Mouth and Cherry. */
  movesBeforeBubble: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
  ),
  /** The moves already played before locks existed keep freezing as they did. */
  movesBeforeLocks: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
  ),
  /**
   * Missing from the games dealt while removing a card always cost 20, which
   * keep that price until they end.
   */
  removalPricing: Schema.optionalKey(Schema.Literal("Rising")),
  /**
   * Saves without this field shuffled the original twelve rewards. The games
   * dealt from Flame, Bow and Sprout on have a shop. Locks went away as the
   * passive cards came in: the games dealt before keep them until they end.
   */
  rewardCount: Schema.optionalKey(
    Schema.Literals([
      Card.rewardsBeforeBubble.length,
      Card.rewardsBeforeShop.length,
      Card.rewardsBeforePassives.length,
      Card.RewardSchema.literals.length,
    ])
  ),
  seed: Schema.Int,
  /**
   * How many cards the first deck had: with 8, Flower is one of them. The games
   * dealt before Cherry doubled what a card scores on being straightened do not
   * say it: they had 8, and keep the rules of then until they end.
   */
  starterCount: Schema.optionalKey(
    Schema.Literals([
      Card.starterDeck.length,
      Card.starterDeckWithFlower.length,
    ])
  ),
  /**
   * Missing from the games dealt while Top only counted other cards, which
   * keep that Top until they end.
   */
  topCounts: Schema.optionalKey(Schema.Literal("Itself")),
});

export type Game = typeof GameSchema.Type;

export const start = (
  seed: number,
  starterCount: NonNullable<Game["starterCount"]> = Card.starterDeck.length
): Game => ({
  moves: [],
  movesBeforeBubble: 0,
  movesBeforeLocks: 0,
  removalPricing: "Rising",
  rewardCount: Card.RewardSchema.literals.length,
  seed,
  starterCount,
  topCounts: "Itself",
});

const oldTrade = (rewards: readonly Card.Reward[]): Run.Trade => ({
  edition: "WithLocks",
  hasShop: false,
  removalPricing: "Fixed",
  rewards,
  starterDeck: Card.starterDeckWithFlower,
});

const starterOf = ({
  starterCount,
  topCounts,
}: Game): Pick<Run.Trade, "edition" | "starterDeck"> => {
  if (starterCount === undefined) {
    return {
      edition: "BeforeReturns",
      starterDeck: Card.starterDeckWithFlower,
    };
  }

  return {
    edition: topCounts === undefined ? "BeforeTopItself" : "Current",
    starterDeck:
      starterCount === Card.starterDeck.length
        ? Card.starterDeck
        : Card.starterDeckWithFlower,
  };
};

/**
 * A game keeps the rewards it was dealt with, the way to choose them and the
 * rules of its new moves.
 */
const tradeOf = (game: Game): Run.Trade => {
  const { removalPricing, rewardCount } = game;

  if (rewardCount === undefined) {
    return oldTrade(Card.originalRewards);
  }

  if (rewardCount === Card.rewardsBeforeBubble.length) {
    return oldTrade(Card.rewardsBeforeBubble);
  }

  if (rewardCount === Card.rewardsBeforeShop.length) {
    return oldTrade(Card.rewardsBeforeShop);
  }

  return rewardCount === Card.rewardsBeforePassives.length
    ? {
        edition: "WithLocks",
        hasShop: true,
        removalPricing: "Fixed",
        rewards: Card.rewardsBeforePassives,
        starterDeck: Card.starterDeckWithFlower,
      }
    : {
        ...Run.currentTrade,
        ...starterOf(game),
        removalPricing: removalPricing ?? "Fixed",
      };
};

export const castFate = (game: Game) => Run.castFate(game.seed, tradeOf(game));

/** These only ever follow a turned card, so they are undone with it. */
const isFollowUp = Move.MoveSchema.isAnyOf([
  "Aim",
  "StopStraightening",
  "Straighten",
]);

/**
 * Games saved under older rules do not say they stopped straightening when
 * nothing else could be paid for then, even if it can be now.
 */
const stopChoosing = (run: Run.Run): Run.Run => ({
  ...run,
  round: Round.stopChoosing(run.round),
});

/** What a game saved under older rules may say of a Bow just tilted. */
const isOldBowMove = Move.MoveSchema.isAnyOf([
  "StopStraightening",
  "Straighten",
]);

/**
 * Bow used to pay the shared price by tilting other cards, and could straighten
 * another Bow. Games saved then keep the table and the points they had.
 */
const replayOldBow = (
  { phase, price, table }: Round.Round,
  move: Move.Move
): Option.Option<Pick<Round.Round, "price" | "table">> => {
  const isAfterBow =
    !Round.PhaseSchema.guards.Straightening(phase) &&
    Array.some(table, ({ kind, upright }) => kind === "Arch" && !upright);

  if (!isAfterBow || !isOldBowMove(move)) {
    return Option.none();
  }

  if (Move.MoveSchema.guards.StopStraightening(move)) {
    return Option.some({ price, table });
  }

  const { payWith, target } = move;

  const paid = Array.map(table, (card) => ({
    ...card,
    upright:
      card.id === target || (card.upright && !Array.contains(payWith, card.id)),
  }));

  return payWith.length === price
    ? Option.some({ price: price + 1, table: paid })
    : Option.none();
};

/** How many of its first moves a saved game made under each older edition. */
export type OlderMoves = Pick<
  Game,
  "historicalMoves" | "movesBeforeBubble" | "movesBeforeLocks"
>;

const editionAt = (
  { edition }: Fate.Fate,
  {
    historicalMoves = 0,
    movesBeforeBubble = 0,
    movesBeforeLocks = 0,
  }: OlderMoves,
  index: number
): Round.Edition => {
  if (index < historicalMoves) {
    return "BeforeScoring";
  }

  if (index < movesBeforeLocks) {
    return "BeforeLocks";
  }

  return index < movesBeforeBubble ? "BeforeBubble" : edition;
};

const playedUnder = (run: Run.Run, edition: Round.Edition): Run.Run => ({
  ...run,
  round: { ...run.round, edition },
});

export const replayMove = (
  fate: Fate.Fate,
  current: Run.Run,
  {
    move,
    index,
    older,
  }: {
    readonly move: Move.Move;
    readonly index: number;
    readonly older: OlderMoves;
  }
) => {
  const dated = playedUnder(current, editionAt(fate, older, index));
  const run = isFollowUp(move) ? dated : stopChoosing(dated);

  return Option.match(replayOldBow(run.round, move), {
    onNone: () => Result.map(Run.play(fate, run, move), (step) => step.run),
    onSome: (changes) =>
      Result.succeed(
        stopChoosing({ ...run, round: { ...run.round, ...changes } })
      ),
  });
};

/** Past the moves made under older editions, the game goes on with its own. */
export const resumeOwn = ({ edition }: Fate.Fate, run: Run.Run) =>
  playedUnder(stopChoosing(run), edition);

/** Fails with the refusal of the first illegal move. */
export const replay = (
  fate: Fate.Fate,
  moves: readonly Move.Move[],
  older: OlderMoves = {}
) => {
  const started: Result.Result<Run.Run, Run.Refusal> = Result.succeed(
    Run.start(fate)
  );

  const replayed = Array.reduce(moves, started, (current, move, index) =>
    Result.flatMap(current, (run) =>
      replayMove(fate, run, { move, index, older })
    )
  );

  return Result.map(replayed, (run) => resumeOwn(fate, run));
};

/** These moves reveal cards, so they cannot be undone. */
const isFinal = Move.MoveSchema.isAnyOf([
  "AddCard",
  "EndTurn",
  "RenewOffer",
  "SkipCard",
]);

/**
 * Takes back the whole last activation, or the card just paid to leave the
 * deck. Whatever revealed a card stays: ending the turn, Cloud, Rain, Bubble,
 * other cards in the shop or a new round.
 */
export const undo = (
  fate: Fate.Fate,
  game: Game
): Option.Option<{ readonly game: Game; readonly run: Run.Run }> =>
  Option.gen(function* undoLastActivation() {
    const index = yield* Array.findLastIndex(
      game.moves,
      (move) => !isFollowUp(move)
    );

    yield* Option.filter(
      Array.get(game.moves, index),
      (move) => !isFinal(move)
    );

    const moves = Array.take(game.moves, index);

    const run = yield* Result.getSuccess(replay(fate, moves, game));

    const undone = yield* Result.getSuccess(replay(fate, game.moves, game));

    // The moves to come are new, even in the place of an older one.
    const dated = {
      ...game,
      movesBeforeBubble: Math.min(game.movesBeforeBubble ?? 0, index),
      movesBeforeLocks: Math.min(game.movesBeforeLocks ?? 0, index),
    };

    const shortened =
      game.historicalMoves === undefined
        ? dated
        : { ...dated, historicalMoves: Math.min(game.historicalMoves, index) };

    const hasSeenCards =
      run.number !== undone.number ||
      run.round.drawPile.length !== undone.round.drawPile.length;

    return yield* hasSeenCards
      ? Option.none()
      : Option.some({ game: { ...shortened, moves }, run });
  });
