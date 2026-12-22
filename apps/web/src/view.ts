import * as Card from "@girazo/rules/card";
import type * as Round from "@girazo/rules/round";
import { Schema } from "effect";
import type { Option } from "effect";

import type { Attention } from "./selection.ts";
import type { Session } from "./session.ts";
import type { Lesson } from "./tutorial.ts";

/** Lo que pide quien juega. */
export const IntentSchema = Schema.TaggedUnion({
  /** Hace lo que la carta hace sin elegir nada más. */
  Activates: { card: Card.IdSchema },
  /** Entre rondas: suma al mazo una de las ofrecidas. */
  AddsCard: { kind: Card.RewardSchema },
  ChoosesOption: { amount: Schema.Int, card: Card.IdSchema },
  Confirms: {},
  EndsTurn: {},
  /** Lo acaba o lo salta: vuelve la partida que esperaba, o empieza una. */
  LeavesTutorial: {},
  /** Entre rondas: quita una copia del mazo. */
  RemovesCard: { kind: Card.KindSchema },
  StartsNew: {},
  StartsTutorial: {},
  /** Cierra el visualizador o abandona la elección, sin jugar nada. */
  StepsBack: {},
  TapsCard: {
    card: Card.IdSchema,
    reach: Schema.Literals(["Direct", "LookFirst"]),
  },
  Undoes: {},
});

export type Intent = typeof IntentSchema.Type;

/** Cuanto necesita la pantalla para pintarse. */
export interface View {
  readonly attention: Attention;
  readonly happenings: readonly Round.Happening[];
  readonly maybeLesson: Option.Option<Lesson>;
  readonly refused: Card.Id | null;
  readonly session: Session;
}
