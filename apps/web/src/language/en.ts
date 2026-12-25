import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import * as Shop from "@girazo/rules/shop";
import { Array, Option } from "effect";

import type { Glyph } from "../art/drawings.ts";
import { line, sign } from "../art/piece.ts";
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
  Bubble: [line`discard this`],
  Heron: [line`ends ${sign("Upright")} with others`, line`+5, +1 per other`],
  Key: [line`+2 points`, line`+5 if you pay 3 or more`],
  Scales: [line`+7 at price 2`],
  Spark: [line`+2 if no ${sign("Ephemeral")}`],
  Top: [
    line`on ${sign("Straighten")} +2 per`,
    line`${sign("Upright")} card, max. 6`,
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

/** Up to the colon, on the cards that pay with more than their own tap. */
const costs: Partial<Record<Card.Kind, string>> = {
  Bubble: "Tap and discard Bubble:",
};

/**
 * What the cards with nothing to choose do on being tapped. Alone, Spider
 * and Wind have nothing to choose either.
 */
const effects: Partial<Record<Card.Kind, string>> = {
  Bell: "score 3 points.",
  Bubble: "draw 2 untapped cards.",
  Cherry: "double your next move that scores this turn.",
  Cloud: "score 1 point.",
  Eye: "score 2 points.",
  Flower:
    "score 1 point for each tapped card, counting Flower. If every card is tapped, score 2 more.",
  Heron: "score 4 points.",
  Igloo: "score 3 points.",
  Lantern: "score 4 points.",
  Lightning:
    "score 3 points, plus 1 for each card you have already tapped this turn.",
  Moon: "thaw every card. Score 2 points, plus 2 for each one you thaw.",
  Mountain: "score 1 point, plus 2 for each other untapped card.",
  Rain: "draw 2 tapped cards and score 1 point.",
  Scales: "score 3 points, or 7 if the price is 2.",
  Spark:
    "score 2 points if there are no fleeting cards. Then create a fleeting Star.",
  Spider: "score 6 points.",
  Spiral: "score twice the price, up to 8 points.",
  Spring: "score 2 points.",
  Star: "score 3 points.",
  Sun: "score 1 point for each card on the table.",
  Top: "score 2 points.",
  Trident: "score 3 points.",
  Wave: "score 2 points.",
  Wind: "score 6 points.",
  Yoyo: "score 2 points.",
};

/** What a card does at another time, in one sentence. */
const notes: Partial<Record<Card.Kind, string>> = {
  Bell: "Whenever you untap another card, score 1.",
  Bubble: "They are discarded at the end of the turn.",
  Cherry: "If Cherry ends a turn tapped, score 2.",
  Eye: "If it ends a turn untapped, score 3.",
  Heron:
    "If it ends a turn untapped with other untapped cards, score 5 points, plus 1 for each of them.",
  Igloo: "Whenever you freeze another card, score 4.",
  Key: "If you pay 3 or more, score 5.",
  Lantern: "While it is untapped, score 1 whenever you tap another card.",
  Spring: "When it untaps, score 4.",
  Top: "When it untaps, score 2 for each untapped card, counting Top, up to 6.",
  Trident: "If it ends a turn tapped and the price is 3, score 5.",
  Wind: "If Wind ends a turn tapped, score 1.",
  Yoyo: "When you untap another card, Yo-yo untaps too.",
};

/** What changes in the games where Top did not count itself. */
const beforeTopItself: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Top: {
    caption: [
      line`on ${sign("Straighten")} +2 per`,
      line`other ${sign("Upright")}, max. 6`,
    ],
    note: "When it untaps, score 2 for each other untapped card, up to 6.",
  },
};

/**
 * What changes in the games where Cherry did not double what untapping scores
 * and Heron added nothing for company.
 */
const beforeReturns: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Cherry: {
    effect: "double the next points you score by using a card this turn.",
  },
  Heron: {
    caption: [
      line`ends ${sign("Upright")}`,
      line`+1 per other ${sign("Upright")}`,
    ],
    note: "If it ends a turn untapped, score 1 point for each other untapped card.",
  },
};

/**
 * What changes on the cards of the games dealt while there were locks, which
 * keep their rules until they end.
 */
const withLocks: Partial<Record<Card.Kind, Partial<CardWords>>> = {
  Lightning: {
    caption: [line`freeze this`],
    cost: "Tap and freeze Lightning:",
    effect: "score 7 points.",
  },
  Moon: {
    caption: [line`frees them`],
    effect:
      "remove all ice and locks. Score 2 points, plus 2 for each card you free.",
  },
  Spider: {
    caption: [line`this round`],
  },
};

const signs: Record<Glyph, string> = {
  Freeze: "freeze",
  Clone: "copy",
  Ephemeral: "fleeting",
  Lock: "lock until the round ends",
  Pile: "card in the deck",
  Place: "draw",
  PlaceTurned: "draw tapped",
  Purse: "points",
  Remove: "discard",
  Straighten: "untap",
  Turn: "tap",
  Upright: "untapped",
};

/** One way to use a card with something to choose. */
export interface Offer extends Pick<
  Activation.Choice,
  "amount" | "prize" | "total"
> {
  readonly name: string;
}

/** A rule in one sentence, for the eye and for a screen reader alike. */
export interface Wording {
  /** Up to the colon. */
  readonly cost: string;
  readonly effect: string;
}

const tapping = ({ name }: Offer, payment: string) =>
  `Tap ${name} and ${payment}:`;

const tap = (name: string) => `Tap ${name}:`;

const straighten = (amount: number) => `untap ${otherCards(amount)}.`;

/** Key scores for it; Flame does not. */
const straightenFor = ({ amount, prize }: Offer) =>
  prize > 0
    ? `untap ${otherCards(amount)} and score ${points(prize)}.`
    : straighten(amount);

const choices: Record<Activation.Means, (offer: Offer) => Wording> = {
  Freezing: (offer) => ({
    cost: tapping(offer, `freeze ${cards(offer.total)}`),
    effect: straighten(offer.amount),
  }),
  Chilling: ({ name }) => ({
    cost: tap(name),
    effect: "freeze another card and score 6 points.",
  }),
  Cloning: ({ name }) => ({
    cost: tap(name),
    effect: "make a fleeting untapped copy of another card.",
  }),
  Turning: ({ name }) => ({
    cost: tap(name),
    effect: "tap another card without activating it and score 6 points.",
  }),
  Locking: ({ name }) => ({
    cost: tap(name),
    effect: "lock another card until the round ends and score 6 points.",
  }),
  Points: (offer) => ({
    cost: tapping(offer, `pay ${points(offer.total)}`),
    effect: straightenFor(offer),
  }),
  Removing: (offer) => ({
    cost: tapping(offer, `discard ${cards(offer.total)}`),
    effect: "untap another and score 4 points.",
  }),
  Straightening: ({ name }) => ({
    cost: tap(name),
    effect: "untap another card for free.",
  }),
  Sweeping: ({ name }) => ({
    cost: `Tap ${name} and discard another tapped card:`,
    effect: "score 7 points.",
  }),
};

const drawOne = (price: number): Wording => ({
  cost: `Pay ${points(price)}:`,
  effect: "draw an untapped card.",
});

const liftWave = (price: number): Wording => ({
  cost: `Pay ${points(price)}:`,
  effect: "untap Wave and score 1.",
});

const explainObstacle = Activation.Obstructed.$match({
  FewInPile: ({ found, needed }) =>
    found === 0
      ? "The deck is empty"
      : `The deck has ${cards(found)}. You need ${needed}`,
  FewPoints: ({ needed, points: owned }) =>
    `You have ${points(owned)}. You need ${needed}`,
  FewRemovable: ({ amount, missing, total }) =>
    `You discard ${total} and untap ${others(amount)}. Counting Mouth, you need ${moreCards(missing)}`,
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
  Cloning: "There is no card you can copy",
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
    confirm: "Copy",
    cost: "The copy enters untapped and lasts this turn.",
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
    confirm: `Discard ${total} and untap ${amount}`,
    cost: `You discard ${cards(total)}, gone for this round.`,
  }),
  Straightening: () => ({
    confirm: "Untap",
    cost: "Free: the price does not rise.",
  }),
  Sweeping: () => ({
    confirm: "Discard and score",
    cost: "It’s gone for this round.",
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
    "Butterfly’s copies",
    ...(canBring("Spark") ? ["Spark’s Star"] : []),
    ...(canBring("Bubble") ? ["the cards Bubble draws"] : []),
  ]);

  return `Fleeting cards are discarded at the end of the turn, once they have scored: ${cardsThatLeave}. They take up space while they are on the table.`;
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
    beforeTopItself,
    captions,
    cherryGain: "next ×2",
    choices,
    cloudDraw: drawOne,
    costs,
    effects,
    ephemeral: "This card is fleeting: it is discarded at the end of the turn.",
    lightningGain: "+3, +1/card",
    names,
    notes,
    /** Drawn between the two options of a card. */
    or: "or",
    /** The same, read aloud. */
    orElse: "Or:",
    signs,
    spiralGain: "2 × price",
    tap,
    waveStraighten: liftWave,
    withLocks,
  },
  /** How a card stands, on its strip and read aloud. */
  state: {
    alreadyTilted: "Already tapped.",
    cannotCloneButterfly: "You can’t copy another Butterfly.",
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
    named: (kind: Card.Kind, isUpright: boolean) =>
      `${names[kind]}, ${isUpright ? "untapped" : "tapped"}.`,
    unavailable: (reason: string) => `Option not available. ${reason}.`,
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
    removeAndDraw: (amount: number) => `Discard and draw ${amount}`,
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
      Cloning: "Choose a card to copy.",
      Turning: "Choose another untapped, unfrozen card.",
      Locking: "Choose a card to lock.",
      Straightening: "Choose a card to untap.",
      Sweeping: "Choose another tapped card to discard.",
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
    stillTapped: (_kind: Card.Kind) => "still tapped",
    untapped: "untapped",
    stillUpright: (_kind: Card.Kind) => "still untapped",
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
            "Cards from your deck discarded by Mouth, Broom and Bubble come back next round.",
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
      `${points(total)}, the maximum.`,
      "Flower scores 3 for tapped cards, plus 2 for tapping all. End the turn.",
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
