import type * as Card from "@girazo/rules/card";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Effect, Option, pipe, Random, Result, Schema } from "effect";

/** Lo que se guarda: la mesa sale de repetir las jugadas. */
export const SaveSchema = Schema.Struct({
  best: Schema.NullOr(Schema.Int),
  game: Game.GameSchema,
});

export type Save = typeof SaveSchema.Type;

export interface Session extends Save {
  readonly order: readonly Card.Kind[];
  readonly round: Round.Round;
}

export interface Played {
  readonly happenings: readonly Round.Happening[];
  readonly session: Session;
}

const MAX_SEED = 2 ** 31 - 1;

const open = Effect.fn("Session.open")(function* openSave(save: Save) {
  const order = yield* Game.shuffle(save.game.seed);

  return Result.map(Game.replay(order, save.game.moves), (round): Session => ({
    ...save,
    order,
    round,
  }));
});

export const dealNew = Effect.gen(function* dealNewRound() {
  const seed = yield* Random.nextIntBetween(1, MAX_SEED);
  const order = yield* Game.shuffle(seed);

  const session: Session = {
    best: null,
    game: Game.start(seed),
    order,
    round: Round.deal(order),
  };

  return session;
});

/** Una partida guardada que ya no cuadra con las reglas se descarta. */
export const resume = Effect.fn("Session.resume")(function* resumeSave(
  maybeSave: Option.Option<Save>
) {
  if (Option.isNone(maybeSave)) {
    return yield* dealNew;
  }

  const opened = yield* open(maybeSave.value);

  const isSettled =
    Result.isSuccess(opened) &&
    !Round.PhaseSchema.guards.Straightening(opened.success.round.phase);

  return isSettled ? opened.success : yield* dealNew;
});

export const toSave = ({ best, game }: Session): Save => ({ best, game });

export const repeat = (session: Session): Session => ({
  ...session,
  game: Game.start(session.game.seed),
  round: Round.deal(session.order),
});

export const play = (
  session: Session,
  move: Move.Move
): Option.Option<Played> =>
  pipe(
    Round.play(session.round, move),
    Result.map(({ happenings, round }): Played => {
      const isFinished = Round.PhaseSchema.guards.Finished(round.phase);

      return {
        happenings,
        session: {
          ...session,
          best: isFinished
            ? Math.max(session.best ?? round.points, round.points)
            : session.best,
          game: {
            ...session.game,
            moves: Array.append(session.game.moves, move),
          },
          round,
        },
      };
    }),
    Result.getSuccess
  );

/** Una activación son varias jugadas: o entran todas, o ninguna. */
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

export const undo = (session: Session): Option.Option<Session> =>
  Option.gen(function* undoLastMove() {
    const game = yield* Game.undo(session.game);

    const round = yield* pipe(
      Game.replay(session.order, game.moves),
      Result.getSuccess
    );

    return { ...session, game, round };
  });

/** Puntos con los que acabó cada turno terminado. */
export const pointsByTurn = ({ game, order }: Session): readonly number[] => {
  const turnEnds = Array.flatMap(game.moves, (move, index) =>
    Move.MoveSchema.guards.EndTurn(move) ? [index + 1] : []
  );

  return pipe(
    turnEnds,
    Array.map((end) => Game.replay(order, Array.take(game.moves, end))),
    Array.getSuccesses,
    Array.map((round) => round.points)
  );
};
