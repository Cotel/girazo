import {
  Array,
  Data,
  Function,
  Option,
  Order,
  pipe,
  Result,
  Schema,
} from "effect";

import * as Card from "./card.ts";
import * as Move from "./move.ts";
import * as Round from "./round.ts";

/**
 * Activating a card that straightens means choosing everything first: how many,
 * which ones and what pays for them. The usual moves come out of here; there
 * are no new rules.
 */
export const PlanSchema = Schema.Struct({
  amount: Schema.Int,
  payWith: Schema.Array(Card.IdSchema),
  source: Card.IdSchema,
  targets: Schema.Array(Card.IdSchema),
});

export type Plan = typeof PlanSchema.Type;

/** How many are straightened, and what that costs in all. */
export interface Bill {
  readonly amount: number;
  readonly total: number;
}

/** Why an option cannot be paid for. */
export type Obstacle = Data.TaggedEnum<{
  FewInPile: { readonly found: number; readonly needed: number };
  /**
   * `needed`: in the older games what is scored on the way counts, so it may be
   * under the cost.
   */
  FewPoints: { readonly needed: number; readonly points: number };
  /** The card straightened stays, so it is needed besides the ones removed. */
  FewRemovable: Bill & { readonly missing: number };
  FewSpaces: { readonly found: number; readonly needed: number };
  FewTargets: { readonly found: number };
  FewToFreeze: { readonly missing: number; readonly total: number };
  NeverFits: { readonly total: number };
}>;

export const Obstructed = Data.taggedEnum<Obstacle>();

/** What a card does to the ones you choose. */
export type Means = Card.Aim | Card.Payment;

/** One of the activations a card offers, with its full cost. */
export interface Choice {
  readonly amount: number;
  readonly maybeObstacle: Option.Option<Obstacle>;
  readonly means: Means;
  /** What the card scores for it, besides what the straightened one scores. */
  readonly prize: number;
  readonly total: number;
}

const { cases } = Move.MoveSchema;

/** Straightening several in a row: the price goes up with each one. */
export const totalFor = (
  payment: Card.Payment,
  { amount, price }: { readonly amount: number; readonly price: number }
) =>
  Array.reduce(
    // `makeBy` never makes fewer than one.
    Array.take(
      Array.makeBy(amount, (index) => Round.costAt(payment, price + index)),
      amount
    ),
    0,
    (total, cost) => total + cost
  );

export const start = (source: Card.Id, amount: number): Plan => ({
  amount,
  payWith: [],
  source,
  targets: [],
});

export const paymentOf = (round: Round.Round, source: Card.Id) =>
  pipe(
    Round.findCard(round, source),
    Option.flatMap(({ kind }) => Card.straightener(kind)),
    Option.map(({ payment }) => payment)
  );

const aimOf = (round: Round.Round, source: Card.Id) =>
  Option.flatMap(Round.findCard(round, source), ({ kind }) =>
    Round.aimOf(round, kind)
  );

export const meansOf = (
  round: Round.Round,
  source: Card.Id
): Option.Option<Means> =>
  Option.orElse(paymentOf(round, source), () => aimOf(round, source));

/** The table with the card already tilted, which is how you choose and pay. */
const tableAfterTurning = (round: Round.Round, source: Card.Id) =>
  Array.map(round.table, (card) =>
    card.id === source ? { ...card, upright: false } : card
  );

const idsOf = (cards: readonly Card.Card[]) => Array.map(cards, ({ id }) => id);

export const targets = (
  round: Round.Round,
  source: Card.Id
): readonly Card.Id[] =>
  Option.isSome(aimOf(round, source))
    ? Round.aimTargets(round, source)
    : idsOf(
        Array.filter(
          round.table,
          (card) => card.id !== source && Round.canBeStraightened(round, card)
        )
      );

interface Played {
  readonly after: Round.Round;
  readonly happenings: readonly Round.Happening[];
  readonly planned: readonly Move.Move[];
}

const playMoves = (
  round: Round.Round,
  planned: readonly Move.Move[]
): Option.Option<Played> => {
  const played = Array.reduce(
    planned,
    Option.some<Round.Step>({ happenings: [], round }),
    (current: Option.Option<Round.Step>, move) =>
      Option.gen(function* playNext() {
        const before = yield* current;
        const step = yield* Result.getSuccess(Round.play(before.round, move));

        return {
          happenings: [...before.happenings, ...step.happenings],
          round: step.round,
        };
      })
  );

  return Option.map(played, ({ happenings, round: after }) => ({
    after,
    happenings,
    planned,
  }));
};

/** Its options are also written while it cannot be used. */
const readyToTurn = (round: Round.Round, source: Card.Id): Round.Round => ({
  ...round,
  phase: Round.PhaseSchema.cases.Playing.make({}),
  table: Array.map(round.table, (card) =>
    card.id === source
      ? { ...card, maybeFreeze: Option.none(), upright: true }
      : card
  ),
});

const straightenWithPoints = (
  round: Round.Round,
  source: Card.Id,
  chosen: readonly Card.Id[]
) =>
  playMoves(readyToTurn(round, source), [
    cases.Turn.make({ card: source }),
    ...Array.map(chosen, (target) =>
      cases.Straighten.make({ payWith: [], target })
    ),
  ]);

/**
 * Whether points pay for these, in this order. In the older games, tilting the
 * card and each one that stands up may score, and that pays for the next one.
 */
const pointsReach = (
  round: Round.Round,
  source: Card.Id,
  chosen: readonly Card.Id[]
) => Option.isSome(straightenWithPoints(round, source, chosen));

const isYoyo = (round: Round.Round, id: Card.Id) =>
  Option.exists(Round.findCard(round, id), ({ kind }) => kind === "Yoyo");

/**
 * Whether the first can be straightened and then the second. A Yoyo stands up
 * behind the first, so it can only go before.
 */
const goesBefore = (
  round: Round.Round,
  source: Card.Id,
  [first, second]: readonly [Card.Id, Card.Id]
) => {
  if (Option.contains(paymentOf(round, source), "Points")) {
    return pointsReach(round, source, [first, second]);
  }

  return !isYoyo(round, second);
};

const goTogether = (
  round: Round.Round,
  source: Card.Id,
  [one, other]: readonly [Card.Id, Card.Id]
) =>
  one !== other &&
  (goesBefore(round, source, [one, other]) ||
    goesBefore(round, source, [other, one]));

const partnersOf = (round: Round.Round, source: Card.Id, id: Card.Id) =>
  Array.filter(targets(round, source), (other) =>
    goTogether(round, source, [id, other])
  );

/** Targets that can go first, with another one left to go second. */
const openers = (round: Round.Round, source: Card.Id): readonly Card.Id[] => {
  const all = targets(round, source);

  return Array.filter(all, (id) =>
    Array.some(
      all,
      (other) => other !== id && goesBefore(round, source, [id, other])
    )
  );
};

/** The points to start with so that none of these payments falls short. */
const pointsToStart = (happenings: readonly Round.Happening[]) => {
  const { lowest } = Array.reduce(
    happenings,
    { balance: 0, lowest: 0 },
    ({ balance, lowest: before }, happening) => {
      if (!("points" in happening)) {
        return { balance, lowest: before };
      }

      const after = Round.Happened.$is("Spent")(happening)
        ? balance - happening.points
        : balance + happening.points;

      return { balance: after, lowest: Math.min(before, after) };
    }
  );

  return -lowest;
};

/** The fewest points that pay for that many targets, chosen at best. */
const fewestPoints = (
  round: Round.Round,
  { amount, source }: Pick<Plan, "amount" | "source">
): Option.Option<number> => {
  const { price } = round;
  const rich = { ...round, points: totalFor("Points", { amount, price }) };
  const all = targets(round, source);

  const orders =
    amount === 2
      ? Array.flatMap(all, (first) =>
          Array.map(Array.difference(all, [first]), (second) => [first, second])
        )
      : Array.map(all, (id) => [id]);

  return pipe(
    orders,
    Array.map((order) => straightenWithPoints(rich, source, order)),
    Array.getSomes,
    Array.map(({ happenings }) => pointsToStart(happenings)),
    Option.liftPredicate(Array.isReadonlyArrayNonEmpty),
    Option.map((needed) => Math.min(...needed))
  );
};

/** Whether there are points for a second target after straightening this one. */
const funds = (round: Round.Round, source: Card.Id, first: Card.Id) =>
  Option.exists(
    straightenWithPoints(round, source, [first]),
    ({ after }) => after.points >= after.price
  );

/**
 * In the older games Flame may need what its first target scores to pay for the
 * second one. These are the ones to choose from until one of them is chosen.
 * Empty if any two go together, since they are played in the order that pays.
 */
export const requiredFirsts = (
  round: Round.Round,
  { amount, source, targets: chosen }: Plan
): readonly Card.Id[] => {
  if (
    Round.scoresAtEnd(round) ||
    amount !== 2 ||
    !Option.contains(paymentOf(round, source), "Points") ||
    Array.some(chosen, (id) => funds(round, source, id))
  ) {
    return [];
  }

  const short = Array.filter(
    targets(round, source),
    (id) => !funds(round, source, id)
  );

  return short.length > 1 ? openers(round, source) : [];
};

/**
 * What other cards score in time to pay for this plan, which only happens in
 * the older games. Unlike the prize, no card says so.
 */
export const pointsFromOthers = (
  round: Round.Round,
  { source, targets: chosen }: Plan
) =>
  pipe(
    [chosen, Array.reverse(chosen), []],
    Array.findFirst((order) => straightenWithPoints(round, source, order)),
    Option.filter(() => !Round.scoresAtEnd(round)),
    Option.match({
      onNone: () => 0,
      onSome: ({ happenings }) =>
        Array.reduce(
          Array.filter(happenings, Round.Happened.$is("Reacted")),
          0,
          (sum, { points }) => sum + points
        ),
    })
  );

/** With both chosen the next pick replaces the first, so only the last stays. */
export const targetOptions = (
  round: Round.Round,
  { amount, source, targets: chosen }: Plan
) => {
  const all = targets(round, source);

  if (amount !== 2) {
    return all;
  }

  return Option.match(Array.last(chosen), {
    onNone: () =>
      Array.filter(all, (id) =>
        Array.isReadonlyArrayNonEmpty(partnersOf(round, source, id))
      ),
    onSome: (last) => {
      const partners = partnersOf(round, source, last);

      return partners.length === all.length - 1 ? all : partners;
    },
  });
};

/** Cards that can pay once these targets are chosen. */
export const payers = (
  round: Round.Round,
  { source, targets: chosen }: Pick<Plan, "source" | "targets">
): readonly Card.Id[] =>
  Option.match(paymentOf(round, source), {
    onNone: () => [],
    onSome: (payment) =>
      idsOf(
        Array.filter(
          tableAfterTurning(round, source),
          (card) =>
            (!Array.contains(chosen, card.id) ||
              Round.paysForItself(payment)) &&
            Round.canPay[payment](round, card)
        )
      ),
  });

/** How many cards have to be chosen to pay. */
export const cardsToPay = (round: Round.Round, { amount, source }: Plan) =>
  pipe(
    paymentOf(round, source),
    Option.filter((payment) => payment !== "Points"),
    Option.match({
      onNone: () => 0,
      onSome: (payment) => totalFor(payment, { amount, price: round.price }),
    })
  );

const fitTogether = (
  round: Round.Round,
  { source, targets: [one, other] }: Plan
) =>
  one === undefined ||
  other === undefined ||
  goTogether(round, source, [one, other]);

export const isComplete = (round: Round.Round, plan: Plan) =>
  plan.targets.length === plan.amount &&
  plan.payWith.length === cardsToPay(round, plan) &&
  (plan.amount !== 0 ||
    !Option.contains(aimOf(round, plan.source), "Turning") ||
    Array.isReadonlyArrayEmpty(targets(round, plan.source))) &&
  fitTogether(round, plan);

type FindObstacle = (
  round: Round.Round,
  source: Card.Id,
  bill: Bill
) => Option.Option<Obstacle>;

const fewPoints = (
  { points }: Round.Round,
  needed: number
): Option.Option<Obstacle> =>
  points < needed
    ? Option.some(Obstructed.FewPoints({ needed, points }))
    : Option.none();

const emptyPile = ({ drawPile }: Round.Round): Option.Option<Obstacle> =>
  Array.isReadonlyArrayEmpty(drawPile)
    ? Option.some(Obstructed.FewInPile({ found: 0, needed: 1 }))
    : Option.none();

const fullTable = (round: Round.Round): Option.Option<Obstacle> =>
  Round.freeSpaces(round) === 0
    ? Option.some(Obstructed.FewSpaces({ found: 0, needed: 1 }))
    : Option.none();

const missingCards = (
  round: Round.Round,
  source: Card.Id,
  needed: number
): Option.Option<number> => {
  const found = payers(round, { source, targets: [] }).length;

  return found < needed ? Option.some(needed - found) : Option.none();
};

const paymentObstacle: Record<Means, FindObstacle> = {
  Freezing: (round, source, { total }) =>
    Option.map(missingCards(round, source, total), (missing) =>
      Obstructed.FewToFreeze({ missing, total })
    ),
  Chilling: () => Option.none(),
  Cloning: () => Option.none(),
  Locking: () => Option.none(),
  Points: (round, source, { amount }) =>
    Option.flatMap(fewestPoints(round, { amount, source }), (needed) =>
      fewPoints(round, needed)
    ),
  Removing: (round, source, { amount, total }) =>
    Option.map(missingCards(round, source, total + amount), (missing) =>
      Obstructed.FewRemovable({ amount, missing, total })
    ),
  Straightening: () => Option.none(),
  Sweeping: () => Option.none(),
  Turning: () => Option.none(),
};

type Unchecked = Omit<Choice, "maybeObstacle">;

/** Straightening one Yoyo brings up the rest: they count as a single target. */
const countTogether = (round: Round.Round, source: Card.Id) => {
  const found = targets(round, source);
  const yoyos = Array.filter(found, (id) => isYoyo(round, id)).length;

  return found.length - Math.max(0, yoyos - 1);
};

const obstacle = (
  round: Round.Round,
  source: Card.Id,
  { amount, means, total }: Unchecked
): Option.Option<Obstacle> => {
  if (means === "Freezing" && total > Round.CAPACITY) {
    return Option.some(Obstructed.NeverFits({ total }));
  }

  if (means === "Cloning" && Round.freeSpaces(round) === 0) {
    return fullTable(round);
  }

  const found = countTogether(round, source);

  return found < amount
    ? Option.some(Obstructed.FewTargets({ found }))
    : paymentObstacle[means](round, source, { amount, total });
};

interface Ability {
  readonly means: Means;
  readonly reach: number;
}

/** What the figures of a card depend on, besides the table. */
type Rate = Pick<Round.Round, "edition" | "price">;

const abilityOf = (rate: Rate, kind: Card.Kind): Option.Option<Ability> =>
  pipe(
    Card.straightener(kind),
    Option.map(({ payment, reach }): Ability => ({ means: payment, reach })),
    Option.orElse(() =>
      Option.map(Round.aimOf(rate, kind), (means) => ({ means, reach: 1 }))
    )
  );

const choicesAt = (
  kind: Card.Kind,
  rate: Rate,
  findObstacle: (choice: Unchecked) => Option.Option<Obstacle>
): readonly Choice[] =>
  Option.match(abilityOf(rate, kind), {
    onNone: () => [],
    onSome: ({ means, reach }) =>
      Array.makeBy(reach, (index) => {
        const amount = index + 1;

        const total = Option.match(Card.straightener(kind), {
          onNone: () => 0,
          onSome: ({ payment }) =>
            totalFor(payment, { amount, price: rate.price }),
        });

        const prize = Round.prizeAt(kind, rate.price);
        const choice = { amount, means, prize, total };

        return { ...choice, maybeObstacle: findObstacle(choice) };
      }),
  });

/**
 * Flame and Key try out every order of their targets, and the face, the label
 * and the large copy of a card all ask for its choices. A round never changes,
 * so it is enough to work them out once.
 */
const choicesIn = Function.memoize((round: Round.Round) =>
  Function.memoize(({ id, kind }: Card.Card): readonly Choice[] =>
    (kind === "Spider" || kind === "Wind") &&
    Array.isReadonlyArrayEmpty(targets(round, id))
      ? []
      : choicesAt(kind, round, (choice) => obstacle(round, id, choice))
  )
);

/**
 * The activations of a card at the current price. With no target,
 * Spider and Wind just score.
 */
export const choices = (
  round: Round.Round,
  card: Card.Card
): readonly Choice[] => choicesIn(round)(card);

const soloObstacles: Partial<
  Record<Card.Kind, (round: Round.Round) => Option.Option<Obstacle>>
> = {
  Bubble: emptyPile,
  Cloud: (round) =>
    pipe(
      fewPoints(round, round.price),
      Option.orElse(() => emptyPile(round)),
      Option.orElse(() => fullTable(round))
    ),
  Spark: fullTable,
  Wave: (round) => fewPoints(round, round.price),
};

const soloObstacle = (round: Round.Round, kind: Card.Kind) =>
  soloObstacles[kind]?.(round) ?? Option.none<Obstacle>();

/** The figures written on a card. */
export interface Terms {
  readonly choices: readonly Choice[];
  /** The rules of its game: what is written on some cards depends on them. */
  readonly edition: Round.Edition;
  /** What stops the effect of a card that does not choose others. */
  readonly maybeObstacle: Option.Option<Obstacle>;
  readonly price: number;
}

export const terms = (round: Round.Round, card: Card.Card): Terms => ({
  choices: choices(round, card),
  edition: round.edition,
  maybeObstacle: soloObstacle(round, card.kind),
  price: round.price,
});

/** Off the table: at price 1 and with nothing in the way. */
export const printedTerms = (
  kind: Card.Kind,
  { edition }: Pick<Round.Round, "edition">
): Terms => ({
  choices: choicesAt(kind, { edition, price: 1 }, Option.none),
  edition,
  maybeObstacle: Option.none(),
  price: 1,
});

/** What leaves nothing to decide is chosen automatically. */
export const fill = (round: Round.Round, plan: Plan): Plan => {
  const possible = targets(round, plan.source);

  const chosen = possible.length === plan.amount ? possible : plan.targets;

  const firsts = requiredFirsts(round, { ...plan, targets: chosen });

  if (firsts.length === 1) {
    return { ...plan, targets: [...firsts, ...chosen] };
  }

  if (chosen.length < plan.amount) {
    return plan;
  }

  const withTargets = { ...plan, targets: chosen };

  const available = payers(round, withTargets);

  return available.length === cardsToPay(round, plan)
    ? { ...withTargets, payWith: available }
    : withTargets;
};

/** What the target in that place costs. */
const costOf = (round: Round.Round, source: Card.Id, index: number) =>
  Option.match(paymentOf(round, source), {
    onNone: () => 0,
    onSome: (payment) => Round.costAt(payment, round.price + index),
  });

/**
 * What pays for each target. One that pays has to do it for itself: frozen by
 * an earlier payment, it could no longer be straightened. A Yoyo that can stand
 * up pays last, to do it behind the first target before the ice holds it. The
 * others go as they are on the table, whatever the order they were chosen in.
 */
const payments = (
  round: Round.Round,
  { payWith, source, targets: chosen }: Plan
): readonly (readonly Card.Id[])[] => {
  const paying = Array.filter(
    round.table,
    ({ id }) => Array.contains(payWith, id) && !Array.contains(chosen, id)
  );

  const [yoyos, others] = Array.partition(paying, (card) =>
    Round.rebounds(round, card) ? Result.succeed(card) : Result.fail(card)
  );

  const ordered = idsOf([...others, ...yoyos]);

  const [, shares] = Array.mapAccum(chosen, 0, (used, target, index) => {
    const own = Array.contains(payWith, target) ? [target] : [];
    const next = used + costOf(round, source, index) - own.length;

    return [next, [...own, ...ordered.slice(used, next)]];
  });

  return shares;
};

const byMostPoints = Order.mapInput(
  Order.flip(Order.Number),
  ({ after }: Played) => after.points
);

const byMostUpright = Order.mapInput(
  Order.flip(Order.Number),
  ({ after }: Played) =>
    Array.filter(after.table, ({ upright }) => upright).length
);

/**
 * The moves of a plan. Without targets, it only tilts the card. Two targets go
 * in the order that leaves more points or, failing that, more upright cards:
 * a Yoyo cannot follow the first one if it had to pay for it.
 */
export const moves = (
  round: Round.Round,
  plan: Plan
): Option.Option<readonly Move.Move[]> => {
  const followUps = (chosen: readonly Card.Id[]): readonly Move.Move[] =>
    Option.isSome(aimOf(round, plan.source))
      ? Array.map(chosen, (target) => cases.Aim.make({ target }))
      : Array.zipWith(
          chosen,
          payments(round, { ...plan, targets: chosen }),
          (target, payWith) => cases.Straighten.make({ payWith, target })
        );

  return pipe(
    [plan.targets, Array.reverse(plan.targets)],
    Array.map((chosen) =>
      playMoves(round, [
        cases.Turn.make({ card: plan.source }),
        ...followUps(chosen),
      ])
    ),
    Array.getSomes,
    Array.sortBy(byMostPoints, byMostUpright),
    Array.head,
    Option.filter(({ after }) => !Round.requiresAim(after)),
    Option.map(({ after, planned }) =>
      Round.PhaseSchema.isAnyOf(["Aiming", "Straightening"])(after.phase)
        ? [...planned, cases.StopStraightening.make({})]
        : planned
    )
  );
};
