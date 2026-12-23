import type * as Fate from "@girazo/rules/fate";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import type * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Effect, Option, pipe, Random, Result, Schema } from "effect";

import * as Ending from "./ending.ts";

/** What is saved: the game is what you get by replaying the moves. */
export const SaveSchema = Schema.Struct({
  game: Game.GameSchema,
  /** Missing from the games saved before giving up was possible. */
  hasGivenUp: Schema.optionalKey(Schema.Boolean),
});

export type Save = typeof SaveSchema.Type;

export interface Session {
  readonly fate: Fate.Fate;
  readonly game: Game.Game;
  /** The stage it was at when the player gave up. */
  readonly maybeLeftAt: Option.Option<Run.Stage>;
  readonly run: Run.Run;
}

export interface Played {
  readonly happenings: readonly Round.Happening[];
  readonly session: Session;
}

const MAX_SEED = 2 ** 31 - 1;

/** A game that is already over stays as it ended. */
export const giveUp = (session: Session): Session =>
  Ending.isOver(session.run.stage)
    ? session
    : {
        ...session,
        maybeLeftAt: Option.some(session.run.stage),
        run: Ending.abandon(session.run),
      };

/**
 * An older save does not say when the rules changed: all the moves it brings
 * were made before.
 */
const datedMoves = (saved: Game.Game): Game.Game => {
  const { length } = saved.moves;

  const dated = {
    ...saved,
    movesBeforeBubble: saved.movesBeforeBubble ?? length,
    movesBeforeLocks: saved.movesBeforeLocks ?? length,
  };

  return saved.rewardCount === undefined && saved.historicalMoves === undefined
    ? { ...dated, historicalMoves: length }
    : dated;
};

const open = Effect.fn("Session.open")(function* openSave({
  game: saved,
  hasGivenUp = false,
}: Save) {
  const game = datedMoves(saved);
  const fate = yield* Game.castFate(game);

  return Result.map(Game.replay(fate, game.moves, game), (run) => {
    const session: Session = { fate, game, maybeLeftAt: Option.none(), run };

    return hasGivenUp ? giveUp(session) : session;
  });
});

export const startNew = Effect.gen(function* startNewGame() {
  const seed = yield* Random.nextIntBetween(1, MAX_SEED);
  const game = Game.start(seed);
  const fate = yield* Game.castFate(game);

  const session: Session = {
    fate,
    game,
    maybeLeftAt: Option.none(),
    run: Run.start(fate),
  };

  return session;
});

/** A saved game that no longer fits the rules is discarded. */
export const resume = Effect.fn("Session.resume")(function* resumeSave(
  maybeSave: Option.Option<Save>
) {
  if (Option.isNone(maybeSave)) {
    return yield* startNew;
  }

  const opened = yield* open(maybeSave.value);

  return Result.isSuccess(opened) ? opened.success : yield* startNew;
});

export const toSave = ({ game, maybeLeftAt }: Session): Save => ({
  game,
  hasGivenUp: Option.isSome(maybeLeftAt),
});

export const play = (
  session: Session,
  move: Move.Move
): Option.Option<Played> =>
  pipe(
    Run.play(session.fate, session.run, move),
    Result.map(({ happenings, run }): Played => ({
      happenings,
      session: {
        ...session,
        game: {
          ...session.game,
          moves: Array.append(session.game.moves, move),
        },
        run,
      },
    })),
    Result.getSuccess
  );

/** One activation is several moves: either all of them go in, or none. */
export const playAll = (
  session: Session,
  moves: readonly Move.Move[]
): Option.Option<Played> =>
  Array.reduce(
    moves,
    Option.some<Played>({ happenings: [], session }),
    (current: Option.Option<Played>, move) =>
      Option.flatMap(current, (before) =>
        Option.map(play(before.session, move), (after) => ({
          happenings: [...before.happenings, ...after.happenings],
          session: after.session,
        }))
      )
  );

/**
 * Each batch costs more than the last, so a second press on a button that has
 * not changed yet asks for a price already paid, and buys nothing.
 */
export const renewOffer = (
  session: Session,
  price: number
): Option.Option<Played> =>
  pipe(
    Option.liftPredicate(session.run.stage, Run.StageSchema.guards.Shopping),
    Option.filter(({ shop }) => Shop.renewalPrice(shop) === price),
    Option.flatMap(() =>
      play(session, Move.MoveSchema.cases.RenewOffer.make({}))
    )
  );

/** Like losing, giving up cannot be undone. */
export const undo = (session: Session): Option.Option<Session> =>
  pipe(
    Option.liftPredicate(session, ({ maybeLeftAt }) =>
      Option.isNone(maybeLeftAt)
    ),
    Option.flatMap(({ fate, game }) => Game.undo(fate, game)),
    Option.map(({ game, run }) => ({ ...session, game, run }))
  );

/** Points at the end of each turn of this round, or when it was given up. */
export const pointsByTurn = ({
  fate,
  game,
  maybeLeftAt,
  run,
}: Session): readonly number[] => {
  const roundStart = Option.match(
    Array.findLastIndex(game.moves, (move) => Run.startsRound(fate, move)),
    { onNone: () => 0, onSome: (index) => index + 1 }
  );

  const turnEnds = Array.flatMap(game.moves, (move, index) =>
    index >= roundStart && Move.MoveSchema.guards.EndTurn(move)
      ? [index + 1]
      : []
  );

  const leftMidTurn = pipe(
    maybeLeftAt,
    Option.filter(Run.StageSchema.guards.Playing),
    Option.map(() => run.round.points),
    Option.toArray
  );

  return pipe(
    turnEnds,
    Array.map((end) => Game.replay(fate, Array.take(game.moves, end), game)),
    Array.getSuccesses,
    Array.map(({ round }) => round.points),
    Array.appendAll(leftMidTurn)
  );
};
