import type * as Fate from "@girazo/rules/fate";
import * as Game from "@girazo/rules/game";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option, pipe, Random, Result, Schema } from "effect";

/** Lo que se guarda: la partida sale de repetir las jugadas. */
export const SaveSchema = Schema.Struct({ game: Game.GameSchema });

export type Save = typeof SaveSchema.Type;

export interface Session extends Save {
  readonly fate: Fate.Fate;
  readonly run: Run.Run;
}

export interface Played {
  readonly happenings: readonly Round.Happening[];
  readonly session: Session;
}

const MAX_SEED = 2 ** 31 - 1;

const open = Effect.fn("Session.open")(function* openSave({ game }: Save) {
  const fate = yield* Run.castFate(game.seed);

  return Result.map(Game.replay(fate, game.moves), (run): Session => ({
    fate,
    game,
    run,
  }));
});

export const startNew = Effect.gen(function* startNewGame() {
  const seed = yield* Random.nextIntBetween(1, MAX_SEED);
  const fate = yield* Run.castFate(seed);

  const session: Session = {
    fate,
    game: Game.start(seed),
    run: Run.start(fate),
  };

  return session;
});

const isMidway = Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"]);

/** Una partida guardada que ya no cuadra con las reglas se descarta. */
export const resume = Effect.fn("Session.resume")(function* resumeSave(
  maybeSave: Option.Option<Save>
) {
  if (Option.isNone(maybeSave)) {
    return yield* startNew;
  }

  const opened = yield* open(maybeSave.value);

  const isSettled =
    Result.isSuccess(opened) && !isMidway(opened.success.run.round.phase);

  return isSettled ? opened.success : yield* startNew;
});

export const toSave = ({ game }: Session): Save => ({ game });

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
  Option.map(Game.undo(session.fate, session.game), ({ game, run }) => ({
    ...session,
    game,
    run,
  }));

const startsRound = Move.MoveSchema.isAnyOf(["AddCard", "RemoveCard"]);

/** Puntos con los que acabó cada turno terminado de esta ronda. */
export const pointsByTurn = ({ fate, game }: Session): readonly number[] => {
  const roundStart = Option.match(
    Array.findLastIndex(game.moves, startsRound),
    { onNone: () => 0, onSome: (index) => index + 1 }
  );

  const turnEnds = Array.flatMap(game.moves, (move, index) =>
    index >= roundStart && Move.MoveSchema.guards.EndTurn(move)
      ? [index + 1]
      : []
  );

  return pipe(
    turnEnds,
    Array.map((end) => Game.replay(fate, Array.take(game.moves, end))),
    Array.getSuccesses,
    Array.map(({ round }) => round.points)
  );
};
