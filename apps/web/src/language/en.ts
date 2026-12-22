import * as Activation from "@girazo/rules/activation";
import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";

import type { Glyph } from "../art/drawings.ts";
import { line, sign, text } from "../art/piece.ts";
import type { Piece } from "../art/piece.ts";
import * as Plural from "./plural.ts";

const plural = Plural.make("en");

const cards = (amount: number) =>
  plural(amount, { one: `${amount} card`, other: `${amount} cards` });

const otherCards = (amount: number) =>
  plural(amount, { one: "another card", other: `${amount} other cards` });

const others = (amount: number) =>
  plural(amount, { one: "another", other: `${amount} others` });

const moreCards = (amount: number) =>
  plural(amount, { one: `${amount} more card`, other: `${amount} more cards` });

const moreTilted = (amount: number) =>
  plural(amount, {
    one: `${amount} more tilted card`,
    other: `${amount} more tilted cards`,
  });

const points = (amount: number) =>
  plural(amount, { one: `${amount} point`, other: `${amount} points` });

const spaces = (amount: number) =>
  plural(amount, { one: `${amount} space`, other: `${amount} spaces` });

const tiltedCards = (amount: number) =>
  plural(amount, {
    one: `${amount} tilted card`,
    other: `${amount} tilted cards`,
  });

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
  Spider: "Spider",
  Spiral: "Snail",
  Star: "Star",
  Sun: "Sun",
  Wave: "Wave",
};

/** What is written under the drawing. */
const captions: Record<Card.Kind, readonly Piece[]> = {
  Arch: line`not used`,
  Butterfly: line`this turn`,
  Cherry: line`next score ×2`,
  Cloud: line`from the deck`,
  Eye: line`ends upright +3`,
  Flower: line`per tilted`,
  GreenArrows: [],
  Lightning: line`freeze this`,
  Moon: line`per space`,
  Mountain: line`per upright`,
  Mouth: line`+4 points`,
  Rain: line`+1 point`,
  RedArrows: [],
  Spider: line`this round`,
  Spiral: line`max. 8`,
  Star: line`points`,
  Sun: line`−1 per ${sign("Pile")}`,
  Wave: [],
};

/** What a card that only scores does when tilted, split where it reads best. */
const gains: Partial<Record<Card.Kind, readonly string[]>> = {
  Cherry: [
    "Score 2 points.",
    "Double the next score",
    "from a card this turn.",
  ],
  Eye: ["Score 2 points."],
  Flower: ["Score 1 point per tilted", "card, including this one."],
  Moon: ["Score 1 point", "per space on the table."],
  Mountain: ["Score 2 points", "per card still upright."],
  Spiral: ["Score twice", "the current price."],
  Star: ["Score 3 points."],
  Sun: ["Score 8 points,", "minus 1 per card", "left in the deck."],
};

/** The small print under the rules of a card. */
const notes: Record<Card.Kind, string> = {
  Arch: "Cards you tilt to pay are not used.",
  Butterfly: "The clone enters upright and leaves at the end of the turn.",
  Cherry: "",
  Cloud: "You can repeat this even while it is tilted or frozen.",
  Eye: "At the end of each turn, if it is upright, score 3 points.",
  Flower: "",
  GreenArrows:
    "You can freeze Sprout itself and the cards you straighten. Those stand up, but can’t tilt until next turn.",
  Lightning: "Frozen until the end of the next turn.",
  Moon: "The table holds 9 cards.",
  Mountain: "",
  Mouth:
    "You can remove Mouth itself. Removed cards are gone for this round only.",
  Rain: "Choose what to straighten before you draw.",
  RedArrows: "The cost shown is the total.",
  Spider:
    "Choose one that is not frozen. It stays frozen until the round ends.",
  Spiral: "8 points at most.",
  Star: "",
  Sun: "Never below 0 points.",
  Wave: "",
};

const signs: Record<Glyph, string> = {
  Freeze: "freeze",
  Clone: "clone",
  FreezeRound: "freeze until the round ends",
  Pile: "card in the deck",
  Place: "draw",
  PlaceTurned: "draw tilted",
  Purse: "points",
  Remove: "remove from the table",
  Straighten: "straighten",
  Turn: "tilt",
};

export interface Wording {
  readonly cost: readonly Piece[];
  readonly effect: string;
  /** The same, as a sentence: the signs mean nothing read aloud. */
  readonly spoken: string;
}

const straighten = (amount: number) => `Straighten ${otherCards(amount)}.`;

const choices: Record<Activation.Means, (bill: Activation.Bill) => Wording> = {
  Freezing: ({ amount, total }) => ({
    cost: line`${sign("Turn")}, ${sign("Freeze")} ${text(`${total} tilted:`)}`,
    effect: straighten(amount),
    spoken: `Tilt this card and freeze ${tiltedCards(total)}. ${straighten(amount)}`,
  }),
  Cloning: () => ({
    cost: line`${sign("Turn")}:`,
    effect: "Clone another card.",
    spoken: "Tilt this card. Clone another card.",
  }),
  Drawing: ({ total }) => ({
    cost: line`${sign("Turn")}, ${sign("PlaceTurned")} ${text(`${tiltedCards(total)}:`)}`,
    effect: "Straighten another card and score 1 point.",
    spoken: `Tilt this card and draw ${tiltedCards(total)}. Straighten another card and score 1 point.`,
  }),
  FreezingForRound: () => ({
    cost: line`${sign("Turn")}, ${sign("FreezeRound")} another tilted card:`,
    effect: "Score 7 points.",
    spoken:
      "Tilt this card and freeze another tilted card until the round ends. Score 7 points.",
  }),
  Points: ({ amount, total }) => ({
    cost: line`${sign("Turn")}, ${text(`${total}`)} ${sign("Purse")}:`,
    effect: straighten(amount),
    spoken: `Tilt this card and pay ${points(total)}. ${straighten(amount)}`,
  }),
  Removing: ({ total }) => ({
    cost: line`${sign("Turn")}, ${sign("Remove")} ${text(`${cards(total)}:`)}`,
    effect: "Straighten another card and score 4 points.",
    spoken: `Tilt this card and remove ${cards(total)}. Straighten another card and score 4 points.`,
  }),
  Turning: ({ amount, total }) => ({
    cost: line`${sign("Turn")}, ${sign("Turn")} ${text(`${otherCards(total)}:`)}`,
    effect: straighten(amount),
    spoken: `Tilt this card and tilt ${otherCards(total)} without using ${plural(total, { one: "it", other: "them" })}. ${straighten(amount)}`,
  }),
};

const drawOne = (price: number): Wording => ({
  cost: line`${text(`${price}`)} ${sign("Purse")}:`,
  effect: "Draw 1 card upright.",
  spoken: `Pay ${points(price)}. Draw 1 card upright.`,
});

const strike: Wording = {
  cost: line`${sign("Turn")}, ${sign("Freeze")} this:`,
  effect: "Score 7 points.",
  spoken: "Tilt and freeze this card. Score 7 points.",
};

const breakWave: Wording = {
  cost: line`${sign("Turn")}:`,
  effect: "Score 2 points.",
  spoken: "Tilt this card. Score 2 points.",
};

const liftWave = (price: number): Wording => ({
  cost: line`${sign("Straighten")} this, ${text(`${price}`)} ${sign("Purse")}:`,
  effect: "Score 1 point.",
  spoken: `Straighten this card and pay ${points(price)}. Score 1 point.`,
});

const explainObstacle = Activation.Obstructed.$match({
  FewInPile: ({ found, needed }) =>
    found === 0
      ? "The deck is empty"
      : `The deck has ${cards(found)}. You need ${needed}`,
  FewPayers: ({ found, needed }) =>
    `You can tilt ${cards(found)} to pay. You need ${needed}`,
  FewPoints: ({ points: owned, total }) =>
    `You have ${points(owned)}. You need ${total}`,
  FewRemovable: ({ amount, missing, total }) =>
    `You remove ${total} and straighten ${others(amount)}. Counting Mouth, you need ${moreCards(missing)}`,
  FewSpaces: ({ found, needed }) =>
    found === 0
      ? "The table is full"
      : `The table has ${spaces(found)}. You need ${needed}`,
  FewTargets: ({ found }) =>
    found === 0
      ? "You can’t straighten another card"
      : `You can only straighten ${cards(found)}`,
  FewTurned: ({ missing, total }) =>
    `You freeze ${total}. Counting Sprout, you need ${moreTilted(missing)}`,
  NeverFits: ({ total }) => `There is no room to freeze ${cards(total)}`,
});

const nothingToAim: Record<Card.Aim, string> = {
  Cloning: "There is no card you can clone",
  FreezingForRound: "You can’t freeze another card",
};

export interface Purchase extends Activation.Bill {
  /** Points left after paying, if paid in points. */
  readonly left: number;
}

export interface Deal {
  readonly confirm: string;
  readonly cost: string;
}

/** The choice under way: its button, and what it takes. */
const deals: Record<Activation.Means, (purchase: Purchase) => Deal> = {
  Freezing: ({ amount, total }) => ({
    confirm: `Freeze ${total} and straighten ${amount}`,
    cost: `You freeze ${tiltedCards(total)}.`,
  }),
  Cloning: () => ({
    confirm: "Clone",
    cost: "The clone enters upright and lasts this turn.",
  }),
  Drawing: ({ amount, total }) => ({
    confirm: `Draw ${total} and straighten ${amount}`,
    cost: `You draw ${tiltedCards(total)}.`,
  }),
  FreezingForRound: () => ({
    confirm: "Freeze and score",
    cost: "You freeze another tilted card until the round ends.",
  }),
  Points: ({ amount, left, total }) => ({
    confirm: `Pay ${total} and straighten ${amount}`,
    cost: `You pay ${points(total)} and have ${left} left.`,
  }),
  Removing: ({ amount, total }) => ({
    confirm: `Remove ${total} and straighten ${amount}`,
    cost: `You remove ${cards(total)} for this round.`,
  }),
  Turning: ({ amount, total }) => ({
    confirm: `Tilt ${total} and straighten ${amount}`,
    cost: `You tilt ${otherCards(total)} without using ${plural(total, { one: "it", other: "them" })}.`,
  }),
};

const throughTurn = (turn: number) => `until the end of turn ${turn}`;

export const en = {
  cards: {
    captions,
    choices,
    clone: "This clone leaves at the end of the turn.",
    cloudDraw: drawOne,
    gains,
    lightning: strike,
    names,
    notes,
    or: "or",
    signs,
    spiralGain: "2 × price",
    waveStraighten: liftWave,
    waveTilt: breakWave,
  },
  /** How a card stands, on its strip and read aloud. */
  state: {
    alreadyTilted: "Already tilted.",
    cannotCloneButterfly: "You can’t clone another Butterfly.",
    chooseFree: "Choose a tilted card to straighten for free.",
    chosen: "Chosen.",
    chosenToPay: "Chosen to pay.",
    chosenToPayForItself: "Chosen to straighten and to freeze.",
    heldUpright: "You can’t tilt it.",
    frozenThroughRound: "Frozen until the round ends.",
    frozenThroughTurn: (turn: number) => `Frozen ${throughTurn(turn)}.`,
    mayJustTilt: "You can also tilt it without using its effect.",
    named: (name: string, isUpright: boolean) =>
      `${name}, ${isUpright ? "upright" : "tilted"}.`,
    orElse: "Or:",
    unavailable: (reason: string) => `Option not available. ${reason}.`,
    whenTilted: "When tilted:",
  },
  obstacles: { explain: explainObstacle, nothingToAim },
  /** What pressing a card does. */
  acts: {
    clickToChoose: "Click to choose",
    justTilt: "Just tilt",
    payAndDraw: (price: number) => `Pay ${price} and draw`,
    payAndStraightenWave: (price: number, gain: number) =>
      `Pay ${price} and straighten Wave (+${gain})`,
    straightenFree: "Straighten for free",
    tiltAndScore: (gain: number) => `Tilt and score ${gain}`,
  },
  choosing: {
    aim: {
      Cloning: "Choose a card to clone.",
      FreezingForRound: "Choose a tilted card to freeze.",
    } satisfies Record<Card.Aim, string>,
    confirmOrChange: "Confirm or change your choice.",
    deals,
    freeze: (done: number, needed: number) =>
      `Choose which: ${done} of ${needed}. The ones you straighten count.`,
    payWith: (done: number, needed: number) =>
      `Choose what to pay with: ${done} of ${needed}.`,
    straighten: (done: number, needed: number) =>
      `Choose what to straighten: ${done} of ${needed}.`,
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
  },
  /** Why a card gives the points it gives, beside the number. */
  tallies: {
    inDeck: (amount: number) => `${amount} in the deck`,
    price: (price: number) => `price ${price}`,
    spaces,
    stillUpright: "still upright",
    tilted: (amount: number) => `${amount} tilted`,
    upright: (amount: number) => `${amount} upright`,
  },
  scoreboard: {
    doubling: "The next score this turn is doubled.",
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
        isFree
          ? "Straightening a card is free."
          : `Straightening costs ${points(price)}.`
      }`,
    straighten: "Straighten",
    turn: "Turn",
  },
  progress: {
    back: "Back",
    copies: (amount: number, name: string) =>
      `${amount} copies of ${name} left`,
    deck: (left: number) =>
      left === 0 ? "Empty deck" : `In the deck: ${left}`,
    goals: "Goal of each round",
    open: "Round and deck",
    title: (round: number) => `Round ${round} of ${Run.ROUNDS}`,
  },
  help: {
    rules: [
      `Beat ${Run.ROUNDS} rounds of ${Round.TURNS} turns. You need ${Run.goals[0]} points in the first and 4 more in each new round. End a round short and you lose.`,
      "You start each round with 3 cards and 0 points. Use as many cards as you like, in any order. You can only tilt upright cards. End the turn whenever you want.",
      "To draw, put the top card of the deck on the table. From turn 2 on, you draw one upright if there is a card and a space for it. Then, if you can, straighten one for free.",
      "Before the colon is the cost. After it, the effect. Tilting a card to pay does not use it.",
      "The price starts at 1 each turn. It goes up by 1 for each card you pay to straighten and each time you use Cloud. Straightening two at the start costs 1 + 2 = 3. The card already shows the total.",
      "A frozen card can’t be straightened until the end of the next turn. With Spider, until the round ends. If Sprout freezes a card it straightens, that card stands up but can’t tilt until the next turn.",
      "Between rounds, add a card to your deck or remove one. With only 6, you must add.",
      "You can’t undo a draw, the end of a turn or the choice between rounds.",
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
    hint: "Choose a card to read it. Confirm to change your deck.",
    next: ({
      canRemove,
      goal,
      round,
    }: {
      readonly canRemove: boolean;
      readonly goal: number;
      readonly round: number;
    }) =>
      `Round ${round} · ${points(goal)}. ${canRemove ? "Add a card or remove one." : "Add a card."}`,
    remove: (name: string) => `Remove ${name}`,
    removeTitle: "Or remove one from your deck",
    smallestDeck: (size: number) => `Your deck needs at least ${cards(size)}`,
  },
  ending: {
    beatAll: `You beat all ${Run.ROUNDS} rounds. Your final deck:`,
    fellShort: (amount: number) =>
      `You were ${points(amount)} short. Your deck:`,
    lost: (round: number) => `You lost in round ${round}`,
    short: (amount: number) => `You are ${points(amount)} short.`,
    won: "You win!",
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
      "Flower counts itself too. End the turn.",
    ],
    betterOrder: (total: number, best: number) => [
      `You have ${total}. You can reach ${best}.`,
      "Undo to try another order, or end the turn.",
    ],
    done: "Tutorial complete",
    eye: ["Tilt Eye or leave it upright?", "Read it before you decide."],
    farewell: `Now you start the first of ${Run.ROUNDS} rounds with the starting deck.`,
    farewellPaused: "Your game is right where you left it.",
    firstCard: [
      "The card is now tilted. You can use it again once you straighten it.",
      "Tilt another.",
    ],
    flameArrives: [
      "You drew Flame. Choose a card to straighten for free.",
      "Then you can tilt it again.",
    ],
    goal: (goal: number) => [
      `Reach ${points(goal)} in ${Round.TURNS} turns.`,
      "Tilt a card to score.",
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
      `Finish with at least ${goal}. Count the Eyes left upright.`,
    ],
    leave: "Start a game",
    leavePaused: "Back to my game",
    order: ["Which one is best left for last?", "See what each one does."],
    play: "Play the tutorial",
    priceResets: ["The price goes back to 1 at the start of each turn."],
    priceRose: (price: number) => [
      `The price goes up to ${price}.`,
      "You can tilt the cards you straightened again.",
    ],
    priceStays: ["You didn’t straighten any cards.", "The price is still 1."],
    readFlame: (canHover: boolean) => [
      "What does Flame do?",
      canHover ? "Point at the card to read it." : "Tap it to read it.",
    ],
    retry: "Try again",
    skip: "Skip tutorial",
  },
  page: {
    description:
      "A card game for one. Tilt your cards, chain their effects and beat eight rounds.",
    failure:
      "Girazo could not start. Check that WebGL is available in your browser.",
    play: "Your move",
    table: "Table",
  },
};

/** English comes first: whatever it says, every other language must say too. */
export type Catalog = typeof en;
