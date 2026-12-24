import { Array, Data, Option, pipe, Result, Schema } from "effect";

import * as Card from "./card.ts";
import * as Fate from "./fate.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";
import * as Shop from "./shop.ts";

export const goals = [22, 26, 30, 34, 38, 42, 46, 50] as const;

export const ROUNDS = goals.length;

/** A round deals this many cards: a smaller deck would run out. */
export const SMALLEST_DECK = Round.DEALT;

/**
 * How many random numbers each round takes from the seed, before the offers.
 * It does not follow the first deck: another figure would change the luck of
 * every saved game.
 */
const LARGEST_DECK = 15;

export const StageSchema = Schema.TaggedUnion({
  /** Between rounds, in the games dealt before the shop. */
  Choosing: { offer: Schema.Array(Card.RewardSchema) },
  Lost: {},
  Playing: {},
  Shopping: { shop: Shop.ShopSchema },
  Won: {},
});

export type Stage = typeof StageSchema.Type;

export const RunSchema = Schema.Struct({
  deck: Schema.Array(Card.KindSchema),
  number: Schema.Int,
  /** Cards paid to leave the deck in the whole game. */
  removals: Schema.Int,
  /** Between rounds and at the end, the round just played. */
  round: Round.RoundSchema,
  stage: StageSchema,
});

export type Run = typeof RunSchema.Type;

export type Refusal = Data.TaggedEnum<{
  CannotAdd: { readonly kind: Card.Kind };
  CannotRemove: { readonly kind: Card.Kind };
  CannotRenew: object;
  CannotSkip: object;
  InRound: { readonly refusal: Round.Refusal };
  WrongStage: { readonly stage: Stage };
}>;

export const Refused = Data.taggedEnum<Refusal>();

export interface Step {
  readonly happenings: readonly Round.Happening[];
  readonly run: Run;
}

const { cases, guards } = StageSchema;

export const isBetweenRounds = StageSchema.isAnyOf(["Choosing", "Shopping"]);

/** What a game brings between rounds and its rules, fixed when it is dealt. */
export type Trade = Pick<
  Fate.Fate,
  "edition" | "hasShop" | "removalPricing" | "starterDeck"
> & {
  readonly rewards: readonly Card.Reward[];
};

export const currentTrade: Trade = {
  edition: "Current",
  hasShop: true,
  removalPricing: "Rising",
  rewards: Card.RewardSchema.literals,
  starterDeck: Card.starterDeck,
};

export const castFate = (seed: number, trade: Trade = currentTrade) =>
  Fate.cast(seed, { ...trade, deckSize: LARGEST_DECK, rounds: ROUNDS });

export const goalOf = ({ number }: Run) => goals[number - 1] ?? 0;

export const reachedGoal = (run: Run) => run.round.points >= goalOf(run);

/** Points over the goal: what the shop is paid with. */
export const surplusOf = (run: Run) => run.round.points - goalOf(run);

export const moneyOf = (run: Run, shop: Shop.Shop) =>
  surplusOf(run) - Shop.spent(shop);

export const canRemove = ({ deck }: Run) => deck.length > SMALLEST_DECK;

const shuffledFor = ({ rewardShuffles }: Fate.Fate, { number }: Run) =>
  rewardShuffles[number - 1] ?? [];

/** Why something in the shop cannot be bought. */
export type Obstacle = Data.TaggedEnum<{
  AlreadyRemoved: object;
  NoCardsLeft: object;
  SmallestDeck: object;
  TooDear: { readonly missing: number };
}>;

export const Obstructed = Data.taggedEnum<Obstacle>();

const tooDear = (money: number, price: number) =>
  money < price
    ? Option.some(Obstructed.TooDear({ missing: price - money }))
    : Option.none();

export const removalObstacle = (
  run: Run,
  shop: Shop.Shop
): Option.Option<Obstacle> => {
  if (Option.isSome(shop.maybeRemoved)) {
    return Option.some(Obstructed.AlreadyRemoved());
  }

  return canRemove(run)
    ? tooDear(moneyOf(run, shop), shop.removalPrice)
    : Option.some(Obstructed.SmallestDeck());
};

export const renewalObstacle = (
  fate: Fate.Fate,
  run: Run,
  shop: Shop.Shop
): Option.Option<Obstacle> =>
  Option.isNone(Shop.nextOffer(shop, shuffledFor(fate, run)))
    ? Option.some(Obstructed.NoCardsLeft())
    : tooDear(moneyOf(run, shop), Shop.renewalPrice(shop));

const startRound = (
  fate: Fate.Fate,
  { deck, number, removals }: Pick<Run, "deck" | "number" | "removals">
): Run => ({
  deck,
  number,
  removals,
  round: Round.deal(
    Fate.shuffle(deck, fate.shuffles[number - 1] ?? []),
    fate.edition
  ),
  stage: cases.Playing.make({}),
});

export const start = (fate: Fate.Fate): Run =>
  startRound(fate, { deck: fate.starterDeck, number: 1, removals: 0 });

const stageAfterRound = (fate: Fate.Fate, run: Run): Stage => {
  if (!reachedGoal(run)) {
    return cases.Lost.make({});
  }

  if (run.number === ROUNDS) {
    return cases.Won.make({});
  }

  const shuffled = shuffledFor(fate, run);

  return fate.hasShop
    ? cases.Shopping.make({
        shop: Shop.open(
          shuffled,
          Shop.removalPriceAfter(run.removals, fate.removalPricing)
        ),
      })
    : cases.Choosing.make({ offer: Shop.firstOffer(shuffled) });
};

const playInRound = (
  fate: Fate.Fate,
  run: Run,
  move: Move.Move
): Result.Result<Step, Refusal> => {
  if (!guards.Playing(run.stage)) {
    return Result.fail(Refused.WrongStage({ stage: run.stage }));
  }

  return pipe(
    Round.play(run.round, move),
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
  run: startRound(fate, {
    deck,
    number: run.number + 1,
    removals: run.removals,
  }),
});

/** The cards that can be taken now. */
export const offerOf = StageSchema.match({
  Choosing: ({ offer }) => offer,
  Lost: () => [],
  Playing: () => [],
  Shopping: ({ shop }) => Shop.offer(shop),
  Won: () => [],
});

const addCard = (
  fate: Fate.Fate,
  run: Run,
  kind: Card.Reward
): Result.Result<Step, Refusal> => {
  if (!isBetweenRounds(run.stage)) {
    return Result.fail(Refused.WrongStage({ stage: run.stage }));
  }

  return Array.contains(offerOf(run.stage), kind)
    ? Result.succeed(nextRound(fate, run, [...run.deck, kind]))
    : Result.fail(Refused.CannotAdd({ kind }));
};

/** The games dealt before the passive cards take one in every shop. */
export const canSkipCard = (fate: Pick<Fate.Fate, "edition" | "hasShop">) =>
  fate.hasShop && !Round.hasLocks(fate);

const skipCard = (fate: Fate.Fate, run: Run): Result.Result<Step, Refusal> => {
  if (!guards.Shopping(run.stage)) {
    return Result.fail(Refused.WrongStage({ stage: run.stage }));
  }

  return canSkipCard(fate)
    ? Result.succeed(nextRound(fate, run, run.deck))
    : Result.fail(Refused.CannotSkip());
};

const without = (deck: readonly Card.Kind[], kind: Card.Kind) =>
  pipe(
    Array.findFirstIndex(deck, (other) => other === kind),
    Option.map((index) => Array.remove(deck, index))
  );

const buyRemoval = (
  run: Run,
  shop: Shop.Shop,
  kind: Card.Kind
): Option.Option<Step> =>
  pipe(
    without(run.deck, kind),
    Option.filter(() => Option.isNone(removalObstacle(run, shop))),
    Option.map((deck) => ({
      happenings: [],
      run: {
        ...run,
        deck,
        removals: run.removals + 1,
        stage: cases.Shopping.make({
          shop: { ...shop, maybeRemoved: Option.some(kind) },
        }),
      },
    }))
  );

/** Before the shop, removing a card was instead of adding one. */
const removeInstead = (
  fate: Fate.Fate,
  run: Run,
  kind: Card.Kind
): Option.Option<Step> =>
  pipe(
    without(run.deck, kind),
    Option.filter(() => canRemove(run)),
    Option.map((deck) => nextRound(fate, run, deck))
  );

const removeCard = (
  fate: Fate.Fate,
  run: Run,
  kind: Card.Kind
): Result.Result<Step, Refusal> => {
  const { stage } = run;

  if (!isBetweenRounds(stage)) {
    return Result.fail(Refused.WrongStage({ stage }));
  }

  return Result.fromOption(
    guards.Shopping(stage)
      ? buyRemoval(run, stage.shop, kind)
      : removeInstead(fate, run, kind),
    () => Refused.CannotRemove({ kind })
  );
};

const renewOffer = (
  fate: Fate.Fate,
  run: Run
): Result.Result<Step, Refusal> => {
  const { stage } = run;

  if (!guards.Shopping(stage)) {
    return Result.fail(Refused.WrongStage({ stage }));
  }

  const { shop } = stage;

  return pipe(
    Shop.nextOffer(shop, shuffledFor(fate, run)),
    Option.filter(() => Option.isNone(renewalObstacle(fate, run, shop))),
    Option.map((next) => ({
      happenings: [],
      run: {
        ...run,
        stage: cases.Shopping.make({
          shop: { ...shop, offers: Array.append(shop.offers, next) },
        }),
      },
    })),
    Result.fromOption(() => Refused.CannotRenew())
  );
};

const leavesShop = Move.MoveSchema.isAnyOf(["AddCard", "SkipCard"]);

/** In the shop, removing a card is one more purchase: the round waits. */
export const startsRound = ({ hasShop }: Fate.Fate, move: Move.Move) =>
  leavesShop(move) || (Move.MoveSchema.guards.RemoveCard(move) && !hasShop);

export const play = (
  fate: Fate.Fate,
  run: Run,
  move: Move.Move
): Result.Result<Step, Refusal> =>
  Move.MoveSchema.matchOrElse(
    move,
    {
      AddCard: ({ kind }) => addCard(fate, run, kind),
      RemoveCard: ({ kind }) => removeCard(fate, run, kind),
      RenewOffer: () => renewOffer(fate, run),
      SkipCard: () => skipCard(fate, run),
    },
    (inRound) => playInRound(fate, run, inRound)
  );
