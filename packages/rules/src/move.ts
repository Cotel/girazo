import { Schema } from "effect";

import * as Card from "./card.ts";

export const MoveSchema = Schema.TaggedUnion({
  /** Entre rondas: suma al mazo una de las ofrecidas. */
  AddCard: { kind: Card.RewardSchema },
  /** A quién clona Mariposa o congela Araña. */
  Aim: { target: Card.IdSchema },
  /** Nube: paga y pone en la mesa la carta de arriba del mazo. */
  DrawCard: { card: Card.IdSchema },
  EndTurn: {},
  /** Entre rondas: quita del mazo una copia. */
  RemoveCard: { kind: Card.KindSchema },
  StopStraightening: {},
  Straighten: { payWith: Schema.Array(Card.IdSchema), target: Card.IdSchema },
  StraightenFree: { target: Card.IdSchema },
  /** Ola: enderezarse es su coste. */
  StraightenItself: { card: Card.IdSchema },
  Turn: { card: Card.IdSchema },
});

export type Move = typeof MoveSchema.Type;
