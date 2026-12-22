import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Schema } from "effect";

import type { Selection } from "./selection.ts";
import type { Session } from "./session.ts";

/** Lo que pide quien juega. */
export const IntentSchema = Schema.TaggedUnion({
  Confirms: {},
  DealsNew: {},
  EndsTurn: {},
  Repeats: {},
  StopsStraightening: {},
  TapsCard: { card: Card.IdSchema },
  Undoes: {},
});

export type Intent = typeof IntentSchema.Type;

/** Cuanto necesita la pantalla para pintarse. */
export interface View {
  readonly happenings: readonly Round.Happening[];
  readonly refused: Card.Id | null;
  readonly selection: Selection;
  readonly session: Session;
}
