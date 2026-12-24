import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Schema } from "effect";
import type { Option } from "effect";

import type { Attention } from "./selection.ts";
import type { Session } from "./session.ts";
import type { Lesson } from "./tutorial.ts";

/** What the player asks for. */
export const IntentSchema = Schema.TaggedUnion({
  /** Does what the card does without choosing anything else. */
  Activates: { card: Card.IdSchema },
  /** Between rounds: adds one of the cards offered to the deck. */
  AddsCard: { kind: Card.RewardSchema },
  ChoosesOption: { amount: Schema.Int, card: Card.IdSchema },
  Confirms: {},
  EndsTurn: {},
  /** Leaves the game unfinished, once confirmed. */
  GivesUp: {},
  /** Finishes or skips it: the waiting game comes back, or a new one starts. */
  LeavesTutorial: {},
  /** Between rounds: removes one copy from the deck; in the shop, paying. */
  RemovesCard: { kind: Card.KindSchema },
  /** In the shop: pays the price it was shown to see three other cards. */
  RenewsOffer: { price: Schema.Int },
  /** In the shop: goes on without taking a card. */
  SkipsCard: {},
  StartsNew: {},
  StartsTutorial: {},
  /** Closes the viewer or drops the choice, without playing anything. */
  StepsBack: {},
  TapsCard: {
    card: Card.IdSchema,
    reach: Schema.Literals(["Direct", "LookFirst"]),
  },
  /** Tilts a card that can also be used without tilting. */
  TiltsCard: { card: Card.IdSchema },
  Undoes: {},
});

export type Intent = typeof IntentSchema.Type;

/** Everything the screen needs to paint itself. */
export interface View {
  readonly attention: Attention;
  readonly happenings: readonly Round.Happening[];
  readonly maybeLesson: Option.Option<Lesson>;
  readonly refused: Card.Id | null;
  readonly session: Session;
}
