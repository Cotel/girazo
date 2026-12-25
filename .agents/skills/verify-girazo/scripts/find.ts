/**
 * Plays legal games until one reaches the table you ask for. The luck of a
 * game comes from its seed alone, so it knows which seeds can bring those cards
 * before playing them.
 */
import { Effect, Option, Result } from "effect";

import * as Session from "../../../../apps/web/src/session.ts";
import * as Card from "../../../../packages/rules/src/card.ts";
import * as Fate from "../../../../packages/rules/src/fate.ts";
import * as Game from "../../../../packages/rules/src/game.ts";
import * as Move from "../../../../packages/rules/src/move.ts";
import * as Round from "../../../../packages/rules/src/round.ts";
import * as Run from "../../../../packages/rules/src/run.ts";
import * as Shop from "../../../../packages/rules/src/shop.ts";
import {
  distinctMovesFrom,
  isMidway,
} from "../../../../packages/rules/test/best-score.ts";
import * as Rules from "./rules.ts";

const POSES = [
  "any",
  "ephemeral",
  "frozen",
  "locked",
  "tapped",
  "up",
] as const;

type Pose = (typeof POSES)[number];

interface WantedCard {
  readonly kind: Card.Kind;
  readonly pose: Pose;
}

type Range = readonly [low: number, high: number];

export interface Wanted {
  readonly cards?: Range;
  readonly deck: readonly Card.Kind[];
  /** Under the rules of the games dealt while Spider locked. */
  readonly hasLocks: boolean;
  /** What is left to spend in the shop. */
  readonly money?: Range;
  readonly multiplier?: Range;
  readonly offer: readonly Card.Kind[];
  readonly points?: Range;
  readonly price?: Range;
  readonly round?: number;
  readonly seconds: number;
  readonly stage: string;
  readonly table: readonly WantedCard[];
  readonly turn?: Range;
}

export const STAGES = ["playing", "free", "shopping", "won", "lost"];

const listOf = (text: string | undefined) =>
  (text ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");

const rangeOf = (text: string): Range => {
  const [, low, high] = /^(\d+)(?:-(\d+))?$/u.exec(text) ?? [];

  if (low === undefined) {
    throw new Error(`"${text}" is not a number or a range such as 10-14`);
  }

  return [Number(low), Number(high ?? low)];
};

const cardOf = (text: string): WantedCard => {
  const [name = "", pose = "up"] = text.split(":");
  const known = POSES.find((one) => one === pose);

  if (known === undefined) {
    throw new Error(`"${pose}" is not a pose. Poses: ${POSES.join(", ")}`);
  }

  return { kind: Rules.kindOf(name), pose: known };
};

type Options = Readonly<Record<string, string | undefined>>;

export const NAMES = [
  "cards",
  "deck",
  "money",
  "multiplier",
  "offer",
  "points",
  "price",
  "round",
  "stage",
  "table",
  "turn",
];

export const wantedFrom = (options: Options, hasLocks: boolean): Wanted => {
  const table = listOf(options["table"]).map(cardOf);

  const ranges = Object.fromEntries(
    ["cards", "money", "multiplier", "points", "price", "turn"].flatMap((name) => {
      const text = options[name];

      return text === undefined ? [] : [[name, rangeOf(text)]];
    })
  );

  const offer = listOf(options["offer"]).map(Rules.kindOf);
  const asksForShop = offer.length > 0 || options["money"] !== undefined;
  const stage = options["stage"] ?? (asksForShop ? "shopping" : "playing");

  if (!STAGES.includes(stage)) {
    throw new Error(`"${stage}" is not a stage. Stages: ${STAGES.join(", ")}`);
  }

  return {
    ...ranges,
    ...(options["round"] === undefined
      ? {}
      : { round: rangeOf(options["round"])[0] }),
    deck: listOf(options["deck"]).map(Rules.kindOf),
    offer,
    seconds: Number(options["seconds"] ?? 40),
    stage,
    hasLocks: hasLocks || table.some(({ pose }) => pose === "locked"),
    table,
  };
};

const inRange = (range: Range | undefined, value: number) =>
  range === undefined || (value >= range[0] && value <= range[1]);

const hasPose = (card: Rules.SeenCard, pose: Pose) =>
  ({
    any: true,
    ephemeral: card.ephemeral,
    frozen: card.frozen > 0,
    locked: card.locked,
    tapped: !card.up,
    up: card.up && card.frozen === 0,
  })[pose];

/** Each card asked for needs one of its own. */
const holds = (
  table: readonly Rules.SeenCard[],
  wanted: readonly WantedCard[]
): boolean => {
  const [first, ...rest] = wanted;

  return (
    first === undefined ||
    table.some(
      (card, index) =>
        card.kind === first.kind &&
        hasPose(card, first.pose) &&
        holds(table.toSpliced(index, 1), rest)
    )
  );
};

const holdsKinds = (
  owned: readonly Card.Kind[],
  wanted: readonly Card.Kind[]
) =>
  wanted.every(
    (kind) =>
      owned.filter((other) => other === kind).length >=
      wanted.filter((other) => other === kind).length
  );

const matches = (session: Session.Session, wanted: Wanted) => {
  const { run } = session;
  const it = Rules.seen(session);

  return (
    Rules.stageOf(session) === wanted.stage &&
    !isMidway(run.round.phase) &&
    (wanted.round === undefined || run.number === wanted.round) &&
    inRange(wanted.turn, it.turn) &&
    inRange(wanted.points, it.points) &&
    inRange(wanted.price, it.price) &&
    inRange(wanted.multiplier, it.multiplier) &&
    inRange(wanted.cards, it.table.length) &&
    holdsKinds(run.deck, wanted.deck) &&
    inRange(wanted.money, Rules.moneyOf(session) ?? 0) &&
    holdsKinds(Run.offerOf(run.stage), wanted.offer) &&
    holds(it.table, wanted.table)
  );
};

/** A run on its way, linked to the one before so its moves can be told. */
interface Path {
  readonly from: Path | null;
  readonly move: Move.Move | null;
  readonly run: Run.Run;
}

const movesOf = (path: Path) => {
  const moves: Move.Move[] = [];

  for (let at: Path | null = path; at !== null; at = at.from) {
    if (at.move !== null) {
      moves.push(at.move);
    }
  }

  return moves.toReversed();
};

const keyOf = ({ round }: Run.Run) => {
  const cards = round.table.map(
    (card) =>
      `${card.id}${card.kind}${card.upright ? "u" : "t"}${card.isLocked ? "l" : ""}${card.isEphemeral ? "e" : ""}${card.maybeFreeze._tag === "Some" ? card.maybeFreeze.value.through : ""}`
  );

  return `${round.price}/${round.multiplier}/${round.points}/${round.turnedCards.length}/${isMidway(round.phase) ? JSON.stringify(round.phase) : round.phase._tag}/${cards.join()}`;
};

/** How hard to look: tables per start, and starts kept from turn to turn. */
interface Effort {
  readonly kept: number;
  readonly perTurn: number;
}

const THOROUGH: Effort = { kept: 12, perTurn: 1500 };

/** A round that only has to be beaten is tried cheaply first. */
const EFFORTS: readonly Effort[] = [
  { kept: 3, perTurn: 120 },
  { kept: 8, perTurn: 500 },
  THOROUGH,
];

/** Points now, and cards ready to give more. */
const worth = ({ round }: Run.Run) =>
  round.points + round.table.filter(({ upright }) => upright).length / 2;

const outside = ([low, high]: Range, value: number) =>
  Math.max(0, low - value, value - high);

/** How much a table looks like the one asked for, rather than how good it is. */
const likeness = (wanted: Wanted) => (run: Run.Run) => {
  const { points, round, stage, table } = wanted;

  // To end a round well, what counts is still the points.
  if (stage === "shopping" || stage === "won") {
    return worth(run);
  }

  const posed = run.round.table.filter((card) =>
    table.some(
      ({ kind, pose }) =>
        card.kind === kind &&
        (pose === "tapped" ? !card.upright : pose === "any" || card.upright)
    )
  ).length;

  const excess =
    points === undefined ? 0 : outside(points, run.round.points);

  return round === undefined && table.length === 0
    ? worth(run) - excess
    : posed * 4 - excess + worth(run) / 100;
};

type Check = (path: Path) => void;

type Rank = (run: Run.Run) => number;

/**
 * One turn, breadth first and up to a limit, from the best tables of the last.
 */
const playTurn = (
  fate: Fate.Fate,
  starts: readonly Path[],
  {
    check,
    perTurn,
    rank,
  }: { readonly check: Check; readonly perTurn: number; readonly rank: Rank }
): readonly Path[] => {
  const ends = new Map<string, Path>();

  for (const start of starts) {
    const known = new Set<string>();
    const queue = [start];

    for (let index = 0; index < queue.length && index < perTurn; index += 1) {
      const path = queue[index] as Path;

      check(path);

      for (const move of distinctMovesFrom(path.run.round)) {
        const { run } = Result.getOrThrow(Run.play(fate, path.run, move));
        const next = { from: path, move, run };
        const key = keyOf(run);

        if (Move.MoveSchema.guards.EndTurn(move)) {
          ends.set(key, next);
        } else if (!known.has(key)) {
          known.add(key);
          queue.push(next);
        }
      }
    }
  }

  return [...ends.values()].toSorted((a, b) => rank(b.run) - rank(a.run));
};

const playRound = (
  fate: Fate.Fate,
  start: Path,
  {
    check,
    effort,
    rank = worth,
  }: { readonly check: Check; readonly effort: Effort; readonly rank?: Rank }
) => {
  let paths: readonly Path[] = [start];

  for (let turn = 1; turn <= Round.TURNS; turn += 1) {
    paths = playTurn(fate, paths.slice(0, effort.kept), {
      check,
      perTurn: effort.perTurn,
      rank,
    });
  }

  return paths;
};

const beatRound = (
  fate: Fate.Fate,
  start: Path,
  { check, efforts }: { readonly check: Check; readonly efforts: number }
) => {
  for (const effort of EFFORTS.slice(0, efforts)) {
    const won = playRound(fate, start, { check, effort }).find(
      ({ run }) => run.stage._tag !== "Lost"
    );

    if (won !== undefined) {
      return won;
    }
  }

  return null;
};

/** Cards that are not in the first deck and have to be won between rounds. */
const missingFrom = (deck: readonly Card.Kind[], needed: readonly Card.Kind[]) => {
  const left = [...deck];

  return needed.filter((kind) => {
    const index = left.indexOf(kind);

    if (index !== -1) {
      left.splice(index, 1);
    }

    return index === -1;
  });
};

/** Cards that score by themselves, best first: a deck of them gets further. */
const STRONG: readonly Card.Kind[] = [
  "Wind",
  "Lightning",
  "Spider",
  "Sun",
  "Mountain",
  "Moon",
  "Spring",
  "Scales",
  "Heron",
  "Cherry",
  "Butterfly",
  "Trident",
  "Flower",
  "Key",
  "Top",
  "Spiral",
];

const rankOf = (kind: Card.Kind) =>
  STRONG.includes(kind) ? STRONG.indexOf(kind) : STRONG.length;

const strongest = (offer: readonly Card.Reward[]) =>
  offer.toSorted(
    (a, b) =>
      rankOf(a) - rankOf(b)
  )[0] as Card.Reward;

const offerIn = (fate: Fate.Fate, round: number) =>
  Shop.firstOffer(fate.rewardShuffles[round - 1] ?? []);

/** What a player who wants these cards takes in each round. */
const planPicks = (fate: Fate.Fate, rounds: number, needed: readonly Card.Kind[]) => {
  let missing = missingFrom(fate.starterDeck, needed);
  let deck = fate.starterDeck;
  const picks: Card.Reward[] = [];

  for (let round = 1; round < rounds; round += 1) {
    const offer = offerIn(fate, round);

    const pick =
      offer.find((kind) => missing.includes(kind)) ?? strongest(offer);

    const index = missing.indexOf(pick);

    missing = index === -1 ? missing : missing.toSpliced(index, 1);
    deck = [...deck, pick];
    picks.push(pick);
  }

  return missing.length > 0 ? null : { deck, picks };
};

const couldBring = (
  fate: Fate.Fate,
  { deck, round }: { deck: readonly Card.Kind[]; round: number },
  wanted: Wanted
) => {
  const order = Fate.shuffle(deck, fate.shuffles[round - 1] ?? []);
  const [, lastTurn] = wanted.turn ?? [1, Round.TURNS];

  // Cards such as Rain bring more, but there is no need to count on them.
  const dealt = order.slice(0, Round.DEALT - Round.TURNS + lastTurn);

  const own = wanted.table.filter(({ pose }) => pose !== "ephemeral");

  return holdsKinds(
    dealt,
    own.map(({ kind }) => kind)
  );
};

export interface Found {
  readonly session: Session.Session;
  readonly tried: number;
}

class Reached extends Error {
  readonly game: Game.Game;
  readonly path: Path;

  constructor(path: Path, game: Game.Game) {
    super("Reached");
    this.game = game;
    this.path = path;
  }
}

class OutOfTime extends Error {}

const blank = { maybeLeftAt: Option.none() };

/** Some poses need another card: only Spider locked, for one. */
const helperFor = ({ kind, pose }: WantedCard): readonly Card.Kind[] => {
  if (pose === "locked") {
    return ["Spider"];
  }

  if (pose === "ephemeral") {
    return [kind === "Star" ? "Spark" : "Butterfly"];
  }

  return [];
};

const neededFor = ({ deck, table }: Wanted) => {
  // A clone is not dealt, but Butterfly has to find the card it copies.
  const own = table
    .filter(({ kind, pose }) => pose !== "ephemeral" || kind !== "Star")
    .map(({ kind }) => kind);

  const helpers = [...new Set(table.flatMap(helperFor))];

  return [...missingFrom(own, [...deck, ...helpers]), ...own];
};

const roundsToTry = (wanted: Wanted) => {
  if (wanted.round !== undefined) {
    return [wanted.round];
  }

  if (wanted.stage === "won") {
    return [Run.ROUNDS];
  }

  const { length } = missingFrom(Card.starterDeck, neededFor(wanted));

  // The first two rounds seldom leave much to spend.
  if (wanted.money !== undefined) {
    return [Math.min(Math.max(length + 1, 3), Run.ROUNDS)];
  }

  return [1, 2, 3].map((extra) => Math.min(length + extra, Run.ROUNDS));
};

/** A new game, or one as it was dealt before locks went away. */
export const dealt = (seed: number, hasLocks: boolean): Game.Game => {
  const game = Game.start(seed);

  if (!hasLocks) {
    return game;
  }

  const { removalPricing: _, starterCount: __, topCounts: ___, ...older } = game;

  return { ...older, rewardCount: Card.rewardsBeforePassives.length };
};

interface Candidate {
  readonly fate: Fate.Fate;
  readonly game: Game.Game;
  readonly picks: readonly Card.Reward[];
  readonly round: number;
}

/** The seeds that can bring those cards, by the luck they were dealt. */
const candidates = function* candidates(
  wanted: Wanted,
  watchClock: () => void
): Generator<Candidate> {
  const needed = neededFor(wanted);

  for (let seed = 1; ; seed += 1) {
    watchClock();

    const game = dealt(seed, wanted.hasLocks);
    const fate = Effect.runSync(Game.castFate(game));

    for (const round of roundsToTry(wanted)) {
      const plan = planPicks(fate, round, needed);

      if (
        plan !== null &&
        holdsKinds(offerIn(fate, round), wanted.offer) &&
        couldBring(fate, { deck: plan.deck, round }, wanted)
      ) {
        yield { fate, game, picks: plan.picks, round };

        break;
      }
    }
  }
};

/** Plays up to the round where the table is looked for. */
const reachRound = (
  { fate, picks }: Candidate,
  options: { readonly check: Check; readonly efforts: number }
) => {
  let path: Path = { from: null, move: null, run: Run.start(fate) };

  for (const kind of picks) {
    const won = beatRound(fate, path, options);

    if (won === null) {
      return null;
    }

    const move = Move.MoveSchema.cases.AddCard.make({ kind });

    path = {
      from: won,
      move,
      run: Result.getOrThrow(Run.play(fate, won.run, move)).run,
    };
  }

  return path;
};

const BATCH = 24;

/** Many games with little effort before a few with a lot. */
export const find = (wanted: Wanted): Found | null => {
  const stopAt = performance.now() + wanted.seconds * 1000;
  let tried = 0;

  const watchClock = () => {
    if (performance.now() > stopAt) {
      throw new OutOfTime();
    }
  };

  const rank = likeness(wanted);
  const source = candidates(wanted, watchClock);

  const search = (candidate: Candidate, efforts: number) => {
    const { fate, game } = candidate;
    const start = reachRound(candidate, { check: watchClock, efforts });

    const check = (reached: Path) => {
      watchClock();

      if (matches({ ...blank, fate, game, run: reached.run }, wanted)) {
        throw new Reached(reached, game);
      }
    };

    if (start !== null) {
      // Beating the round is not enough to have money left.
      const effort =
        wanted.money === undefined
          ? (EFFORTS[efforts - 1] ?? THOROUGH)
          : THOROUGH;

      for (const end of playRound(fate, start, {
        check,
        effort,
        rank,
      })) {
        check(end);
      }
    }
  };

  try {
    while (true) {
      const batch = Array.from({ length: BATCH }, () => source.next().value as Candidate);

      for (const efforts of EFFORTS.keys()) {
        for (const candidate of batch) {
          tried += 1;
          search(candidate, efforts + 1);
        }
      }
    }
  } catch (error) {
    if (error instanceof Reached) {
      const save: Session.Save = {
        game: { ...error.game, moves: movesOf(error.path) },
        hasGivenUp: false,
      };

      return { session: Rules.open(JSON.stringify(save)), tried };
    }

    if (error instanceof OutOfTime) {
      return null;
    }

    throw error;
  }
};
