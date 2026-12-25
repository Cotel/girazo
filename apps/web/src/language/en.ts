import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Option } from "effect";

import type { Glyph } from "../art/drawings.ts";
import { line, sign, text } from "../art/piece.ts";
import type { Piece } from "../art/piece.ts";
import type { CardWords } from "./card-words.ts";
import * as Plural from "./plural.ts";

const plural = Plural.make("en");

const either = Plural.either("en");

const every = Plural.every("en");

const cards = (amount: number) =>
  plural(amount, { one: `${amount} card`, other: `${amount} cards` });

const otherCards = (amount: number) =>
  plural(amount, { one: "another card", other: `${amount} other cards` });

const others = (amount: number) =>
  plural(amount, { one: "another", other: `${amount} others` });

const moreCards = (amount: number) =>
  plural(amount, { one: `${amount} more card`, other: `${amount} more cards` });

const points = (amount: number) =>
  plural(amount, { one: `${amount} point`, other: `${amount} points` });

const spaces = (amount: number) =>
  plural(amount, { one: `${amount} space`, other: `${amount} spaces` });

const names: Record<Card.Kind, string> = {
  Arch: "Bow",
  Butterfly: "Butterfly",
  Cherry: "Cherry",
  Cloud: "Cloud",
  Eye: "Eye",
  Flower: "Flower",
  GreenArrows: "Sprout",
  Lightning: "Lightning",
  Moon: "Moon",
  Mountain: "Mountain",
  Mouth: "Mouth",
  Rain: "Rain",
  RedArrows: "Flame",
  Wind: "Wind",
  Spring: "Spring",
  Spider: "Spider",
  Spiral: "Snail",
  Star: "Star",
  Sun: "Sun",
  Wave: "Wave",
  Broom: "Broom",
  Bubble: "Bubble",
  Heron: "Heron",
  Key: "Key",
  Scales: "Scales",
  Spark: "Spark",
  Top: "Top",
  Trident: "Trident",
  Bell: "Bell",
  Lantern: "Lantern",
  Yoyo: "Yo-yo",
  Igloo: "Igloo",
};

/** What is written under the drawing, in one line or two. */
const captions: Record<Card.Kind, readonly (readonly Piece[])[]> = {
  Arch: [line`except Bow`],
  Butterfly: [line`${sign("Ephemeral")} this turn`],
  Cherry: [line`ends tapped +2`],
  Cloud: [],
  Eye: [line`ends ${sign("Upright")} +3`],
  Flower: [line`+2 if all`],
  GreenArrows: [],
  Lightning: [line`already tapped`, line`this turn`],
  Moon: [line`removes all ${sign("Freeze")}`],
  Mountain: [line`per other ${sign("Upright")}`],
  Mouth: [line`+4 points`],
  Rain: [line`from the deck`],
  RedArrows: [],
  Wind: [line`ends tapped +1`],
  Spring: [line`on ${sign("Straighten")} +4`],
  Spider: [],
  Spiral: [line`max. 8`],
  Star: [line`points`],
  Sun: [line`per card in play`],
  Wave: [],
  Broom: [line`another tapped`],
  Bubble: [line`remove this`],
  Heron: [
    line`ends ${sign("Upright")} +1 per other ${sign("Upright")}`,
    line`+5 if any`,
  ],
  Key: [line`+2, from 3: +5`],
  Scales: [line`+7 at price 2`],
  Spark: [line`+2 if no ${sign("Ephemeral")}`],
  Top: [
    line`on ${sign("Straighten")} +2 per`,
    line`other ${sign("Upright")}, max. 6`,
  ],
  Trident: [line`ends tapped`, line`at price 3: +5`],
  Bell: [line`on ${sign("Straighten")} another +1`],
  Lantern: [
    line`on ${sign("Turn")} another +1`,
    line`if this is ${sign("Upright")}`,
  ],
  Yoyo: [
    line`on ${sign("Straighten")} another`,
    line`${sign("Straighten")} this`,
  ],
  Igloo: [line`on ${sign("Freeze")} another +4`],
};

/** What a card that only scores does when tapped, split where it reads best. */
const gains: Partial<Record<Card.Kind, readonly string[]>> = {
  Cherry: ["Double the next card", "that scores when", "tapped or untapped."],
  Eye: ["Score 2 points."],
  Flower: ["Score 1 per tapped card,", "including this one."],
  Lightning: ["Score 3 plus 1 for each", "card already tapped", "this turn."],
  Moon: [
    "Score 2. Remove all ice",
    "and score 2 more for each",
    "card you thaw.",
  ],
  Mountain: ["Score 1 point plus 2", "per untapped card."],
  Wind: ["Score 6 points."],
  Spring: ["Score 2 points."],
  Spider: ["Score 6 points."],
  Spiral: ["Score twice", "the current price."],
  Star: ["Score 3 points."],
  Sun: ["Score 1 per card", "on the table."],
  Heron: ["Score 4 points."],
  Scales: ["Score 3 points, or 7", "if the price is 2."],
  Top: ["Score 2 points."],
  Trident: ["Score 3 points."],
  Bell: ["Score 3 points."],
  Lantern: ["Score 4 points."],
  Yoyo: ["Score 2 points."],
  Igloo: ["Score 3 points."],
};

/** The small print under the rules of a card. */
const notes: Record<Card.Kind, string> = {
  Arch: "It neither pays nor raises the price.",
  Butterfly: "The clone enters untapped and leaves at the end of the turn.",
  Cherry:
    "This turn only. More Cherries: up to ×4. If it ends a turn tapped, +2.",
  Cloud:
    "You can pay to draw as often as you like, even while it is tapped or frozen.",
  Eye: "At the end of each turn, if it is untapped, score 3 points.",
  Flower: "If all cards are now tapped, score 2 extra points in total.",
  GreenArrows:
    "Any card counts: untapped, already frozen, Sprout itself or the ones you untap. You can’t tap or untap a frozen card until the next turn ends.",
  Lightning:
    "Each card counts only once, even if it is no longer on the table.",
  Moon: "Cards stay tapped or untapped as they were. Fleeting cards still leave.",
  Mountain: "",
  Mouth:
    "You remove one card fewer than the price, but at least one. It can be Mouth itself. Removed cards are gone for this round only.",
  Rain: "If only one card fits or is left, you draw one. With none, you still score.",
  RedArrows: "The cost shown is the total.",
  Wind: "If you can’t tap another card, you still score. At the end of each turn, if Wind is tapped, score 1 point.",
  Spring:
    "Whenever you untap Spring, score 4 points, even if you untap it for free. Entering untapped doesn’t count.",
  Spider:
    "Any other card counts: untapped, tapped or already frozen. You can’t tap or untap it until the next turn ends. If there is no other card, you still score.",
  Spiral: "8 points at most.",
  Star: "",
  Sun: "",
  Wave: "",
  Broom:
    "It can be frozen or fleeting. Removed cards are gone for this round only. If there is none, you can just tap Broom, but it doesn’t score.",
  Bubble:
    "Bubble leaves first, so its space is free. It comes back next round. If only one card fits or is left, you draw one. The cards you draw leave at the end of the turn.",
  Heron:
    "If it ends a turn untapped: +1 per other untapped card, and +5 if there is any.",
  Key: "Score 2 points if you pay 1 or 2, or 5 if you pay 3 or more.",
  Scales: "",
  Spark:
    "The Star doesn’t come from the deck. It enters untapped and leaves at the end of the turn.",
  Top: "Whenever you untap Top, even for free, score 2 points for each other untapped card, up to 6.",
  Trident:
    "At the end of each turn, if it is tapped and the price is exactly 3, score 5 points.",
  Bell: "Whenever another card untaps, even for free, score 1 point. Bell can be tapped or untapped.",
  Lantern:
    "While Lantern is untapped, score 1 point whenever another card is tapped.",
  Yoyo: "When another card untaps, Yo-yo untaps too, for free. Not while frozen.",
  Igloo:
    "Whenever another card freezes, score 4 points. Freezing a frozen card doesn’t count.",
};

/**
 * What changes in the games where Cherry did not double what untapping scores
 * and Heron added nothing for company.
 */
const beforeReturns: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Cherry: {
    gain: ["Double the next score", "from a card this turn."],
    note: "Another Cherry doubles it again, up to ×4. At the end of each turn, if it is tapped, score 2 points.",
  },
  Heron: {
    caption: [
      line`ends ${sign("Upright")}`,
      line`+1 per other ${sign("Upright")}`,
    ],
    note: "At the end of each turn, if it is untapped, score 1 point for each other untapped card.",
  },
};

/**
 * What changes on the cards of the games dealt while there were locks, which
 * keep their rules until they end.
 */
const withLocks: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Broom: {
    note: "It can be frozen, locked or fleeting. Removed cards are gone for this round only. If there is none, you can just tap Broom, but it doesn’t score.",
  },
  GreenArrows: {
    note: "Any card counts: untapped, already frozen, locked, Sprout itself or the ones you untap. You can’t tap or untap a frozen card until the next turn ends.",
  },
  Lightning: {
    caption: [line`freeze this`],
    note: "Frozen until the end of the next turn.",
  },
  Moon: {
    caption: [line`frees them`],
    gain: [
      "Score 2. Remove all ice",
      "and locks, and score 2 more",
      "for each card you free.",
    ],
  },
  Spider: {
    caption: [line`this round`],
    note: "Any other card counts. A locked card can’t be untapped. If it is untapped, you can still tap it unless it is frozen. If there is no other card, you still score.",
  },
};

const signs: Record<Glyph, string> = {
  Freeze: "freeze",
  Clone: "clone",
  Ephemeral: "leaves at the end of the turn",
  Lock: "lock until the round ends",
  Pile: "card in the deck",
  Place: "draw",
  PlaceTurned: "draw tapped",
  Purse: "points",
  Remove: "remove from the table",
  Straighten: "untap",
  Turn: "tap",
  Upright: "untapped",
};

/** What a choice costs, and what the card scores for it. */
export type Offer = Pick<Activation.Choice, "amount" | "prize" | "total">;

export interface Wording {
  readonly cost: readonly Piece[];
  readonly effect: string;
  /** The same, as a sentence: the signs mean nothing read aloud. */
  readonly spoken: string;
}

const straighten = (amount: number) => `Untap ${otherCards(amount)}.`;

/** Key scores for it; Flame does not. */
const straightenFor = ({ amount, prize }: Offer) =>
  prize > 0
    ? `Untap ${otherCards(amount)} and score ${points(prize)}.`
    : straighten(amount);

const choices: Record<Activation.Means, (offer: Offer) => Wording> = {
  Freezing: ({ amount, total }) => ({
    cost: line`${sign("Turn")}, ${sign("Freeze")} ${text(`${cards(total)}:`)}`,
    effect: straighten(amount),
    spoken: `Tap this card and freeze ${cards(total)}. ${straighten(amount)}`,
  }),
  Chilling: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Freeze another card and score 6 points.",
    spoken: "Tap this card. Freeze another card and score 6 points.",
  }),
  Cloning: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Clone another card.",
    spoken: "Tap this card. Clone another card.",
  }),
  Turning: () => ({
    cost: line`${sign("Turn")}:`,
    effect:
      "Tap another untapped card without activating it and score 6 points.",
    spoken:
      "Tap this card. Tap another untapped card without activating it and score 6 points.",
  }),
  Locking: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Lock another card until the round ends and score 6 points.",
    spoken:
      "Tap this card. Lock another card until the round ends and score 6 points.",
  }),
  Points: (offer) => ({
    cost: line`${sign("Turn")}, ${text(`${offer.total}`)} ${sign("Purse")}:`,
    effect: straightenFor(offer),
    spoken: `Tap this card and pay ${points(offer.total)}. ${straightenFor(offer)}`,
  }),
  Removing: ({ total }) => ({
    cost: line`${sign("Turn")}, ${sign("Remove")} ${text(`${cards(total)}:`)}`,
    effect: "Untap another card and score 4 points.",
    spoken: `Tap this card and remove ${cards(total)}. Untap another card and score 4 points.`,
  }),
  Straightening: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Untap another card that is not a Bow.",
    spoken: "Tap this card. Untap another card that is not a Bow.",
  }),
  Sweeping: () => ({
    cost: line`${sign("Turn")}, ${sign("Remove")} 1:`,
    effect: "Remove another tapped card and score 7 points.",
    spoken: "Tap this card. Remove another tapped card and score 7 points.",
  }),
};

const pour: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Draw 2 tapped cards and score 1 point.",
  spoken: "Tap this card. Draw 2 tapped cards and score 1 point.",
};

const burst: Wording = {
  cost: line`${sign("Turn")}, ${sign("Remove")} this:`,
  effect: "Draw 2 untapped cards. They are fleeting.",
  spoken: "Tap and remove this card. Draw 2 untapped cards. They are fleeting.",
};

const createStar: Wording = {
  cost: line`${sign("Turn")}:`,
  effect:
    "Create a fleeting Star. If there was no fleeting card, score 2 points.",
  spoken:
    "Tap this card. Create a fleeting Star. If there was no fleeting card, score 2 points.",
};

const tiltCloud: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Score 1 point.",
  spoken: "Tap this card. Score 1 point.",
};

const drawOne = (price: number): Wording => ({
  cost: line`${text(`${price}`)} ${sign("Purse")}:`,
  effect: "Draw 1 untapped card.",
  spoken: `Pay ${points(price)}. Draw 1 untapped card.`,
});

const strike: Wording = {
  cost: line`${sign("Turn")}, ${sign("Freeze")} this:`,
  effect: "Score 7 points.",
  spoken: "Tap and freeze this card. Score 7 points.",
};

const breakWave: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Score 2 points.",
  spoken: "Tap this card. Score 2 points.",
};

const liftWave = (price: number): Wording => ({
  cost: line`${sign("Straighten")} this, ${text(`${price}`)} ${sign("Purse")}:`,
  effect: "Score 1 point.",
  spoken: `Untap this card and pay ${points(price)}. Score 1 point.`,
});

const explainObstacle = Activation.Obstructed.$match({
  FewInPile: ({ found, needed }) =>
    found === 0
      ? "The deck is empty"
      : `The deck has ${cards(found)}. You need ${needed}`,
  FewPoints: ({ needed, points: owned }) =>
    `You have ${points(owned)}. You need ${needed}`,
  FewRemovable: ({ amount, missing, total }) =>
    `You remove ${total} and untap ${others(amount)}. Counting Mouth, you need ${moreCards(missing)}`,
  FewSpaces: ({ found, needed }) =>
    found === 0
      ? "The table is full"
      : `The table has ${spaces(found)}. You need ${needed}`,
  FewTargets: ({ found }) =>
    found === 0
      ? "You can’t untap another card"
      : `You can only untap ${cards(found)}`,
  FewToFreeze: ({ missing, total }) =>
    `You freeze ${total}. Counting Sprout, you need ${moreCards(missing)}`,
  NeverFits: ({ total }) => `There is no room to freeze ${cards(total)}`,
});

/** Spider and Wind score even without a target. */
export type NeedyAim = Exclude<Card.Aim, "Chilling" | "Locking" | "Turning">;

const nothingToAim: Record<NeedyAim, string> = {
  Cloning: "There is no card you can clone",
  Straightening: "There is no card Bow can untap",
  Sweeping: "There is no other tapped card",
};

export interface Purchase extends Activation.Bill {
  /** Points left after paying, unless it takes some still to be scored. */
  readonly maybeLeft: Option.Option<number>;
}

export interface Deal {
  readonly confirm: string;
  readonly cost: string;
}

/** The choice under way: its button, and what it takes. */
const deals: Record<Activation.Means, (purchase: Purchase) => Deal> = {
  Freezing: ({ amount, total }) => ({
    confirm: `Freeze ${total} and untap ${amount}`,
    cost: `You freeze ${cards(total)}.`,
  }),
  Chilling: () => ({
    confirm: "Freeze and score",
    cost: "Frozen until the end of the next turn.",
  }),
  Cloning: () => ({
    confirm: "Clone",
    cost: "The clone enters untapped and lasts this turn.",
  }),
  Turning: () => ({
    confirm: "Tap and score",
    cost: "The other card doesn’t activate.",
  }),
  Locking: () => ({
    confirm: "Lock and score",
    cost: "You can’t untap it for the rest of the round.",
  }),
  Points: ({ amount, maybeLeft, total }) => ({
    confirm: `Pay ${total} and untap ${amount}`,
    cost: Option.match(maybeLeft, {
      onNone: () => `You pay ${points(total)}.`,
      onSome: (left) => `You pay ${points(total)} and have ${left} left.`,
    }),
  }),
  Removing: ({ amount, total }) => ({
    confirm: `Remove ${total} and untap ${amount}`,
    cost: `You remove ${cards(total)} for this round.`,
  }),
  Straightening: () => ({
    confirm: "Untap",
    cost: "Free: the price does not rise.",
  }),
  Sweeping: () => ({
    confirm: "Remove and score",
    cost: "You remove it for this round.",
  }),
};

const throughTurn = (turn: number) => `until the end of turn ${turn}`;

/** What the game being played can have: help says nothing of the rest. */
export interface HelpScope {
  readonly canBring: (kind: Card.Kind) => boolean;
  readonly canSkipCard: boolean;
  /** Whether a move scores once every card has moved, and Cherry doubles it. */
  readonly scoresAtEnd: boolean;
  readonly hasLocks: boolean;
  readonly removalPricing: Shop.RemovalPricing;
}

const namesOf = ({ canBring }: HelpScope, kinds: readonly Card.Kind[]) =>
  Array.map(Array.filter(kinds, canBring), (kind) => names[kind]);

const ownScores = (scope: HelpScope) => {
  const ending = namesOf(scope, ["Eye", "Heron", "Wind", "Trident", "Cherry"]);
  const returning = namesOf(scope, ["Spring", "Top"]);
  const watching = namesOf(scope, ["Bell", "Lantern", "Igloo"]);

  const cherry = scope.scoresAtEnd
    ? `Cherry doubles the whole of the next move that scores: of these points, only those of ${every(returning)}. What ${every(watching)} score doesn’t use up the ×2.`
    : "Cherry doesn’t double these points.";

  const onReturn = plural(returning.length, {
    one: `, and ${every(returning)} whenever you untap it, even for free`,
    other: `, and ${every(returning)} whenever you untap them, even for free`,
  });

  return Array.join(
    [
      `Some cards score on their own: ${every(ending)} at the end of the turn${Array.isReadonlyArrayEmpty(returning) ? "" : onReturn}.`,
      ...(Array.isReadonlyArrayEmpty(watching)
        ? []
        : [`${every(watching)} score when something happens to another card.`]),
      cherry,
    ],
    " "
  );
};

const fleeting = ({ canBring }: HelpScope) => {
  const cardsThatLeave = every([
    "Butterfly’s clones",
    ...(canBring("Spark") ? ["Spark’s Star"] : []),
    ...(canBring("Bubble") ? ["the cards Bubble draws"] : []),
  ]);

  return `Fleeting cards leave at the end of the turn, once they have scored: ${cardsThatLeave}. They take up space while they are on the table.`;
};

const ice = ({ hasLocks }: HelpScope) =>
  hasLocks
    ? "You can’t tap or untap a frozen card until the end of the next turn. A locked card can’t be untapped for the rest of the round, but if it is untapped you can still tap it. A card can be both: then it can’t be tapped or untapped until the ice melts. Moon removes ice and locks."
    : "You can’t tap or untap a frozen card until the end of the next turn. Moon removes the ice.";

const removal = ({ removalPricing }: HelpScope) => {
  const price = `removing a card from your deck costs ${Shop.removalPriceAfter(0, removalPricing)}`;

  return removalPricing === "Rising"
    ? `${price}, and ${Shop.REMOVAL_STEP} more for each one you have removed in the whole game, once per shop`
    : `${price}, once per shop`;
};

export const en = {
  cards: {
    flowerGain: "+1/tapped",
    beforeReturns,
    bubble: burst,
    captions,
    cherryGain: "×2, max. ×4",
    choices,
    cloudDraw: drawOne,
    cloudTilt: tiltCloud,
    ephemeral: "This card is fleeting: it leaves at the end of the turn.",
    gains,
    lightning: strike,
    lightningGain: "+3, +1/card",
    names,
    notes,
    or: "or",
    rain: pour,
    signs,
    spark: createStar,
    spiralGain: "2 × price",
    waveStraighten: liftWave,
    waveTilt: breakWave,
    withLocks,
  },
  /** How a card stands, on its strip and read aloud. */
  state: {
    alreadyTilted: "Already tapped.",
    cannotCloneButterfly: "You can’t clone another Butterfly.",
    chooseFree: "Choose a tapped card to untap for free.",
    chosen: "Chosen.",
    chosenToPay: "Chosen to pay.",
    chosenToPayForItself: "Chosen to untap and to freeze.",
    frozenThroughTurn: (turn: number) =>
      `Frozen ${throughTurn(turn)} unless Moon thaws it.`,
    frozenUpright: "You can’t tap it.",
    locked: "Locked until the round ends unless Moon removes the lock.",
    lockedTilted: "You can’t untap it.",
    lockedUpright: "You can tap it, but not untap it afterwards.",
    mayJustTilt: "You can also tap it without using its effect.",
    named: (name: string, isUpright: boolean) =>
      `${name}, ${isUpright ? "untapped" : "tapped"}.`,
    orElse: "Or:",
    unavailable: (reason: string) => `Option not available. ${reason}.`,
    whenTilted: "When tapped:",
  },
  obstacles: { explain: explainObstacle, nothingToAim },
  /** What pressing a card does. */
  acts: {
    clickToChoose: "Click to choose",
    createStar: (gain: number) =>
      gain > 0 ? `Create Star (+${gain})` : "Create Star",
    justTilt: "Just tap",
    payAndDraw: (price: number) => `Pay ${price} and draw`,
    payAndStraightenWave: (price: number, gain: number) =>
      `Pay ${price} and untap Wave (+${gain})`,
    removeAndDraw: (amount: number) => `Remove and draw ${amount}`,
    straightenFree: "Untap for free",
    tiltAndDraw: (amount: number, gain: number) =>
      `Tap and draw ${amount} (+${gain})`,
    tiltAndMultiply: (multiplier: number) =>
      `Tap: leaves ×${multiplier} waiting`,
    tiltAndScore: (gain: number) => `Tap and score ${gain}`,
  },
  choosing: {
    aim: {
      Chilling: "Choose a card to freeze.",
      Cloning: "Choose a card to clone.",
      Turning: "Choose another untapped, unfrozen card.",
      Locking: "Choose a card to lock.",
      Straightening: "Choose a card to untap.",
      Sweeping: "Choose another tapped card to remove.",
    } satisfies Record<Card.Aim, string>,
    /** What these score helps to pay for the other one. */
    startWith: (cardNames: readonly string[]) =>
      `Start with ${either(cardNames)}.`,
    /** The same, when these are only some of those that would do. */
    startWithSome: (cardNames: readonly string[]) =>
      `Try ${either(cardNames)}.`,
    confirmOrChange: "Confirm or change.",
    deals,
    freeze: (done: number, needed: number) =>
      `Choose which: ${done} of ${needed}. Any card counts.`,
    payWith: (done: number, needed: number) =>
      `Choose what to pay with: ${done} of ${needed}.`,
    straighten: (done: number, needed: number) =>
      `Choose what to untap: ${done} of ${needed}.`,
  },
  arrival: {
    drawn: (name: string) => `You draw ${name}.`,
    emptyDeck: "No draw: the deck is empty.",
    fullTable: "No draw: the table is full.",
  },
  buttons: {
    cancel: "Cancel selection",
    close: "Close",
    endRound: "End round",
    endTurn: "End turn",
    newGame: "New game",
    play: "Play",
    undo: "Undo",
    undoRemoval: "Put it back",
  },
  /** Why a card gives the points it gives, beside the number. */
  tallies: {
    onTable: (amount: number) => `${amount} in play`,
    allTilted: (amount: number) => `${amount} · all +2`,
    accompanied: (amount: number, extra: number) =>
      `${amount} untapped · +${extra}`,
    /** By a Moon that also removes locks. */
    freed: (amount: number) => `${amount} freed`,
    thawed: (amount: number) => `${amount} thawed`,
    price: (price: number) => `price ${price}`,
    froze: (amount: number) => `${amount} frozen`,
    tiltedBefore: (amount: number) => `${amount} already tapped`,
    stoodUp: (amount: number) => `${amount} just untapped`,
    stillTapped: "still tapped",
    untapped: "untapped",
    stillUpright: "still untapped",
    tilted: (amount: number) => `${amount} tapped`,
    upright: (amount: number) => `${amount} untapped`,
  },
  scoreboard: {
    multiplying: (multiplier: number) => `Cherry’s ×${multiplier} is waiting.`,
    free: "Free",
    of: (goal: number) => `of ${goal}`,
    spoken: ({
      goal,
      isFree,
      owned,
      price,
      round,
      turn,
    }: {
      readonly goal: number;
      readonly isFree: boolean;
      readonly owned: number;
      readonly price: number;
      readonly round: number;
      readonly turn: number;
    }) =>
      `Round ${round} of ${Run.ROUNDS}. You have ${points(owned)}. The goal is ${goal}. Turn ${turn} of ${Round.TURNS}. ${
        isFree ? "Untapping a card is free." : `Price: ${price}.`
      }`,
    price: "Price",
    turn: "Turn",
  },
  progress: {
    back: "Back",
    copies: (amount: number, name: string) =>
      `${amount} copies of ${name} left`,
    deck: (left: number) =>
      left === 0 ? "Empty deck" : `In the deck: ${left}`,
    giveUp: "Give up",
    giveUpTitle: "Give up?",
    giveUpWarning: "You will lose this game and can’t get it back.",
    goals: "Goal of each round",
    open: "Round and deck",
    title: (round: number) => `Round ${round} of ${Run.ROUNDS}`,
  },
  help: {
    rules: (scope: HelpScope): readonly string[] => [
      `Beat ${Run.ROUNDS} rounds of ${Round.TURNS} turns. You need ${Run.goals[0]} points in the first and 4 more in each new round. End a round short and you lose.`,
      "You start each round with 3 cards and 0 points. Use as many cards as you like, in any order. You can only tap untapped cards. End the turn whenever you want.",
      "To draw, put the top card of the deck on the table. From turn 2 on, you draw one untapped if there is a card and a space for it. Then, if you can, untap one for free.",
      ...(scope.canBring("Wind")
        ? [
            "Wind taps another untapped card without activating it if possible. It can’t tap frozen cards. It scores 6 either way.",
          ]
        : []),
      ownScores(scope),
      fleeting(scope),
      "Before the colon is the cost. After it, the effect.",
      ...(scope.scoresAtEnd
        ? [
            "First you pay, then the cards move and at the end you score. What you score in a move can’t pay for it.",
            "Cards removed by Mouth, Broom and Bubble come back next round.",
          ]
        : []),
      "The price starts at 1 each turn. It goes up by 1 for each card you pay to untap and each time you pay with Cloud. Bow neither pays it nor raises it. Untapping two at the start costs 1 + 2 = 3. The card already shows the total.",
      ice(scope),
      `Between rounds there is a shop. ${scope.canSkipCard ? "You can take one of three cards for free, or go on without one" : "You take one of three cards for free"}. You spend the points you scored over the goal: three new cards cost ${Shop.RENEWAL_STEP}, and ${Shop.RENEWAL_STEP} more each time, but every shop starts again at ${Shop.RENEWAL_STEP}; ${removal(scope)}. You lose what you don’t spend.`,
      "You can’t undo a draw, the end of a turn, the three new cards or going on to the next round.",
      "You can give up from the “Round and deck” menu.",
      "Keyboard: arrows or 1 to 9 to move, Esc to go back, Z to undo and T to end the turn.",
    ],
    signs: {
      ...signs,
      EndRound: "end round",
      EndTurn: "end turn",
      Progress: "round and deck",
      Undo: "undo",
    },
    title: "How to play",
  },
  chooser: {
    add: (name: string) => `Add ${name}`,
    addTitle: "Add a card",
    beaten: (round: number, total: number) =>
      `Round ${round} beaten with ${points(total)}`,
    chooseCard: "Choose a card",
    chooseOneToAdd: "Choose a card to add",
    explain: Run.Obstructed.$match({
      AlreadyRemoved: () => "Only one per shop",
      NoCardsLeft: () => "No new cards left",
      SmallestDeck: () => `Minimum: ${cards(Run.SMALLEST_DECK)}`,
      TooDear: ({ missing }) => `You need ${missing} more`,
    }),
    hold: "Touch and hold a card to see it up close.",
    money: (_amount: number) => "To spend",
    next: ({
      goal,
      round,
    }: {
      readonly goal: number;
      readonly round: number;
    }) => `Round ${round} · ${points(goal)}`,
    offered: (kinds: readonly string[]) =>
      `On offer: ${Array.join(kinds, ", ")}.`,
    remove: (name: string) => `Remove ${name}`,
    removeFor: (name: string, price: number) =>
      `Remove ${name} for ${points(price)}`,
    removed: (name: string) => `You removed ${name}`,
    removePaying: "Pay to remove one",
    removeTitle: "Or remove one from your deck",
    renew: "Three new cards",
    renewFor: (price: number) => `See three new cards for ${points(price)}`,
    skip: "Continue without a card",
    smallestDeck: (size: number) => `Your deck needs at least ${cards(size)}`,
    spokenMoney: (amount: number) => `You have ${points(amount)} to spend.`,
    takeTitle: "Take a card",
  },
  ending: {
    beatAll: `You beat all ${Run.ROUNDS} rounds. Your final deck:`,
    fellShort: (amount: number) =>
      `You were ${points(amount)} short. Your deck:`,
    gaveUp: (round: number) => `You gave up in round ${round}`,
    gaveUpAfter: (round: number) => `You gave up after beating round ${round}`,
    lost: (round: number) => `You lost in round ${round}`,
    short: (amount: number) => `You are ${points(amount)} short.`,
    won: "You win!",
    yourDeck: "Your deck:",
  },
  /** A turn by its number, on the table and in the result. */
  turnNumber: (turn: number) => `Turn ${turn}`,
  settings: {
    done: "Done",
    effects: "Effects",
    full: "Full",
    motion: "Motion",
    mute: "Mute",
    muteChannel: { effects: "Mute effects", music: "Mute music" },
    muted: "muted",
    music: "Music",
    reduced: "Reduced",
    system: (isReduced: boolean) =>
      `Same as system (${isReduced ? "reduced" : "full"})`,
    title: "Sound and motion",
    titleSilent: "Sound and motion: all muted",
    volume: (volume: number) => `${volume}%`,
  },
  tutorial: {
    best: (total: number) => [
      `${points(total)}, the most you can get.`,
      "Flower scores 3 for the tapped cards and 2 more because all are tapped. End the turn.",
    ],
    betterOrder: (total: number, best: number) => [
      `You have ${total}. You can reach ${best}.`,
      "Undo to try another order, or end the turn.",
    ],
    done: "Tutorial complete",
    eye: ["Tap Eye or leave it untapped?", "Read it before you decide."],
    farewell: `Now you start the first of ${Run.ROUNDS} rounds with the starting deck.`,
    farewellPaused: "Your game is right where you left it.",
    firstCard: [
      "The card is now tapped. You can use it again once you untap it.",
      "Tap another.",
    ],
    flameArrives: [
      "You drew Flame. Choose a card to untap for free.",
      "Then you can tap it again.",
    ],
    goal: (goal: number) => [
      `Reach ${points(goal)} in ${Round.TURNS} turns.`,
      "Tap a card to score.",
    ],
    lastTurn: ({
      goal,
      short,
    }: {
      readonly goal: number;
      /** Zero once the goal is reached. */
      readonly short: number;
    }) => [
      short > 0
        ? `Last turn. You are ${points(short)} short.`
        : `Last turn. You have reached ${goal}.`,
      `Finish with at least ${goal}. Count the Eyes left untapped.`,
    ],
    leave: "Start a game",
    leavePaused: "Back to my game",
    order: ["Which one is best left for last?", "See what each one does."],
    play: "Play the tutorial",
    priceResets: ["The price goes back to 1 at the start of each turn."],
    priceRose: (price: number) => [
      `The price goes up to ${price}.`,
      "The cards you untapped can be tapped again.",
    ],
    priceStays: ["You didn’t untap any cards.", "The price is still 1."],
    readFlame: (canHover: boolean) => [
      "What does Flame do?",
      canHover ? "Point at the card to read it." : "Touch it to read it.",
    ],
    retry: "Try again",
    skip: "Skip tutorial",
  },
  page: {
    description:
      "A card game for one. Tap your cards, chain their effects and beat eight rounds.",
    failure:
      "Girazo could not start. Check that WebGL is available in your browser.",
    play: "Your move",
    table: "Table",
  },
};

/** English comes first: whatever it says, every other language must say too. */
export type Catalog = typeof en;
