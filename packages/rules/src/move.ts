import { Schema } from "effect";

import * as Card from "./card.ts";

export const MoveSchema = Schema.TaggedUnion({
  EndTurn: {},
  StopStraightening: {},
  Straighten: { payWith: Schema.Array(Card.IdSchema), target: Card.IdSchema },
  StraightenFree: { target: Card.IdSchema },
  Turn: { card: Card.IdSchema },
});

export type Move = typeof MoveSchema.Type;
