import { Array, Data, Option, pipe, Result, Schema } from "effect";

import * as Card from "./card.ts";
import * as Fate from "./fate.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";

export const goals = [22, 26, 30, 34, 38, 42, 46, 50] as const;

export const ROUNDS = goals.length;

/** A round deals this many cards: a smaller deck would run out. */
export const SMALLEST_DECK = Round.DEALT;

const LARGEST_DECK = Card.starterDeck.length + ROUNDS - 1;

export const StageSchema = Schema.TaggedUnion({
  Choosing: { offer: Schema.Array(Card.RewardSchema) },
  Lost: {},
  Playing: {},
  Won: {},
});

export type Stage = typeof StageSchema.Type;

export const RunSchema = Schema.Struct({
  deck: Schema.Array(Card.KindSchema),
  number: Schema.Int,
  /** Between rounds and at the end, the round just played. */
  round: Round.RoundSchema,
  stage: StageSchema,
});

export type Run = typeof RunSchema.Type;

export type Refusal = Data.TaggedEnum<{
  CannotAdd: { readonly kind: Card.Kind };
  CannotRemove: { readonly kind: Card.Kind };
  InRound: { readonly refusal: Round.Refusal };
  WrongStage: { readonly stage: Stage };
}>;

export const Refused = Data.taggedEnum<Refusal>();

export interface Step {
  readonly happenings: readonly Round.Happening[];
  readonly run: Run;
}

const { cases, guards } = StageSchema;

export const castFate = (
  seed: number,
  rewards: readonly Card.Reward[] = Card.RewardSchema.literals
) => Fate.cast(seed, { deckSize: LARGEST_DECK, rewards, rounds: ROUNDS });

export const goalOf = ({ number }: Run) => goals[number - 1] ?? 0;

export const reachedGoal = (run: Run) => run.round.points >= goalOf(run);

export const canRemove = ({ deck }: Run) => deck.length > SMALLEST_DECK;

const startRound = (
  fate: Fate.Fate,
  { deck, number }: { readonly deck: readonly Card.Kind[]; number: number }
): Run => ({
  deck,
  number,
  round: Round.deal(Fate.shuffle(deck, fate.shuffles[number - 1] ?? [])),
  stage: cases.Playing.make({}),
});

export const start = (fate: Fate.Fate): Run =>
  startRound(fate, { deck: Card.starterDeck, number: 1 });

const stageAfterRound = (fate: Fate.Fate, run: Run): Stage => {
  if (!reachedGoal(run)) {
    return cases.Lost.make({});
  }

  return run.number === ROUNDS
    ? cases.Won.make({})
    : cases.Choosing.make({ offer: fate.offers[run.number - 1] ?? [] });
};

const playInRound = (
  fate: Fate.Fate,
  run: Run,
  move: Move.Move,
  isHistorical = false
): Result.Result<Step, Refusal> => {
  if (!guards.Playing(run.stage)) {
    return Result.fail(Refused.WrongStage({ stage: run.stage }));
  }

  return pipe(
    Round.play(run.round, move, isHistorical),
    Result.mapError((refusal) => Refused.InRound({ refusal })),
    Result.map(({ happenings, round }) => {
      const played = { ...run, round };

      return {
        happenings,
        run: Round.PhaseSchema.guards.Finished(round.phase)
          ? { ...played, stage: stageAfterRound(fate, played) }
          : played,
      };
    })
  );
};

const nextRound = (
  fate: Fate.Fate,
  run: Run,
  deck: readonly Card.Kind[]
): Step => ({
  happenings: [],
  run: startRound(fate, { deck, number: run.number + 1 }),
});

const addCard = (
  fate: Fate.Fate,
  run: Run,
  kind: Card.Reward
): Result.Result<Step, Refusal> => {
  if (!guards.Choosing(run.stage)) {
    return Result.fail(Refused.WrongStage({ stage: run.stage }));
  }

  return Array.contains(run.stage.offer, kind)
    ? Result.succeed(nextRound(fate, run, [...run.deck, kind]))
    : Result.fail(Refused.CannotAdd({ kind }));
};

const removeCard = (
  fate: Fate.Fate,
  run: Run,
  kind: Card.Kind
): Result.Result<Step, Refusal> => {
  if (!guards.Choosing(run.stage)) {
    return Result.fail(Refused.WrongStage({ stage: run.stage }));
  }

  return pipe(
    Array.findFirstIndex(run.deck, (other) => other === kind),
    Option.filter(() => canRemove(run)),
    Option.map((index) => nextRound(fate, run, Array.remove(run.deck, index))),
    Result.fromOption(() => Refused.CannotRemove({ kind }))
  );
};

export const play = (
  fate: Fate.Fate,
  run: Run,
  move: Move.Move,
  isHistorical = false
): Result.Result<Step, Refusal> =>
  Move.MoveSchema.matchOrElse(
    move,
    {
      AddCard: ({ kind }) => addCard(fate, run, kind),
      RemoveCard: ({ kind }) => removeCard(fate, run, kind),
    },
    (inRound) => playInRound(fate, run, inRound, isHistorical)
  );
