import { Schema } from "effect";

import * as Card from "./card.ts";

export const MoveSchema = Schema.TaggedUnion({
  /** Between rounds. */
  AddCard: { kind: Card.RewardSchema },
  /** The target of Bow, Butterfly, Spider or Wind. */
  Aim: { target: Card.IdSchema },
  /** Cloud. */
  DrawCard: { card: Card.IdSchema },
  EndTurn: {},
  /** Between rounds: removes a single copy. */
  RemoveCard: { kind: Card.KindSchema },
  /** In the shop: pays to see three other cards. */
  RenewOffer: {},
  /** In the shop: goes on to the next round without taking a card. */
  SkipCard: {},
  StopStraightening: {},
  Straighten: { payWith: Schema.Array(Card.IdSchema), target: Card.IdSchema },
  StraightenFree: { target: Card.IdSchema },
  /** Wave, the only card that may straighten itself: that is its cost. */
  StraightenItself: { card: Card.IdSchema },
  Turn: { card: Card.IdSchema },
});

export type Move = typeof MoveSchema.Type;
