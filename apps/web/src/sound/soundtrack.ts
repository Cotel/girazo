import type * as Card from "@girazo/rules/card";
import * as Run from "@girazo/rules/run";
import { Array, Number, Option, pipe } from "effect";

import * as Beats from "../beats.ts";
import * as Change from "../change.ts";
import * as Selection from "../selection.ts";
import type * as View from "../view.ts";
import * as Cue from "./cue.ts";

/** A sound, the second it starts and the card it comes from. */
export interface Note {
  readonly at: number;
  readonly cue: Cue.Cue;
  readonly level: number;
  readonly maybeCard: Option.Option<Card.Id>;
}

const { Cued } = Cue;

const note = (
  cue: Cue.Cue,
  {
    at = 0,
    card,
    level = 1,
  }: { at?: number; card?: Card.Id; level?: number } = {}
): Note => ({ at, cue, level, maybeCard: Option.fromUndefinedOr(card) });

const clampStep = Number.clamp({ maximum: Cue.TOP_STEP, minimum: 0 });

const clampPrice = Number.clamp({ maximum: Cue.TOP_PRICE, minimum: 0 });

/** The swish of the card starts before it settles. */
const SLIDE = 0.12;

const PASSABLE = 4;

const PLENTY = 8;

const weightOf = (points: number) => {
  if (points < PASSABLE) {
    return 0;
  }

  return points < PLENTY ? 1 : 2;
};

const scoring = (beat: Beats.Scoring, step: number): readonly Note[] => {
  const { card, isDoubled, points, tally } = beat;
  const counted = Array.drop(tally.origins, 1);
  const end = Beats.settlesAt(beat);

  return [
    ...Array.map(counted, (_origin, index) =>
      note(Cued.Counts.make({ step: clampStep(step + index) }), {
        at: beat.at + index * Beats.COUNT_APART,
        card,
      })
    ),
    note(
      isDoubled
        ? Cued.Doubles.make({ step: clampStep(step) })
        : Cued.Scores.make({ step: clampStep(step), weight: weightOf(points) }),
      { at: end, card }
    ),
  ];
};

/** It sounds when the card settles or, if it does not fly, when it appears. */
const arrival = (card: Card.Id, at: number, hasMotion: boolean) =>
  note(Cued.Arrives.make({}), {
    at: hasMotion ? at + Beats.FALL - SLIDE : at,
    card,
  });

interface Stage {
  readonly hasMotion: boolean;
  readonly land: number;
  readonly step: number;
}

/** Payments of many cards sound softer than the card being activated. */
const ASIDE = 0.55;

const notesOf = (
  beat: Beats.Beat,
  { hasMotion, land, step }: Stage
): readonly Note[] =>
  Beats.Beating.$match(beat, {
    Arrives: ({ at, card }) => [arrival(card, at, hasMotion)],
    Clones: ({ at, card }) => [note(Cued.Clones.make({}), { at, card })],
    Freezes: ({ at, card, isForRound }) => [
      note(isForRound ? Cued.FreezesForRound.make({}) : Cued.Freezes.make({}), {
        at,
        card,
      }),
    ],
    Leaves: ({ at, card }) => [note(Cued.Bites.make({}), { at, card })],
    Loses: ({ at, card }) => [note(Cued.Spends.make({}), { at, card })],
    Scores: (scored) => scoring(scored, step),
    Straightens: ({ at, card, price }) => [
      note(Cued.Rises.make({ price: clampPrice(price) }), { at, card }),
    ],
    Turns: ({ at, card }) => {
      const level = at === 0 ? 1 : ASIDE;

      return [
        ...(hasMotion ? [note(Cued.Swings.make({}), { at, card, level })] : []),
        note(Cued.Slaps.make({}), { at: at + land, card, level }),
      ];
    },
  });

const verdictOf = Run.StageSchema.match({
  Choosing: () => Option.some(Cued.PassesRound.make({})),
  Lost: () => Option.some(Cued.Loses.make({})),
  Playing: () => Option.none<Cue.Cue>(),
  Won: () => Option.some(Cued.Wins.make({})),
});

export interface Heard extends Change.Change {
  readonly beats: readonly Beats.Beat[];
  readonly hasMotion: boolean;
  readonly land: number;
}

const roundOf = ({ session }: View.View) => session.run.round;

/**
 * Each round starts again from the bottom, and each card used climbs a step.
 */
const stepOf = (view: View.View) =>
  Math.max(0, Beats.streak(view.session.game.moves) - 1);

const playing = ({
  after,
  beats,
  before,
  hasMotion,
  land,
}: Heard): readonly Note[] => {
  const { run } = after.session;
  const step = stepOf(after);
  const last = Beats.lastAt(beats);
  const paid = Beats.allPaidAt(beats, hasMotion);
  const goal = Run.goalOf(run);

  const isOver = !Run.StageSchema.guards.Playing(run.stage);

  const reaches =
    !isOver && roundOf(before).points < goal && roundOf(after).points >= goal;

  return [
    ...(Beats.endsTurn(after.session.game.moves)
      ? [note(Cued.EndsTurn.make({}))]
      : []),
    ...Array.flatMap(beats, (beat) => notesOf(beat, { hasMotion, land, step })),
    ...(Beats.armsDouble(roundOf(after), beats)
      ? [note(Cued.DoublingWaits.make({}), { at: last + Beats.ARM })]
      : []),
    ...(reaches ? [note(Cued.ReachesGoal.make({}), { at: paid })] : []),
    ...pipe(
      verdictOf(run.stage),
      Option.map((cue) => note(cue, { at: Beats.understoodAt(beats) })),
      Option.toArray
    ),
  ];
};

const chosen = Selection.AttentionSchema.match({
  Choosing: ({ plan }) => plan.targets.length + plan.payWith.length + 1,
  Consulting: () => 0,
  Idle: () => 0,
});

const attending = ({
  after: { attention: next },
  before: { attention: old },
}: Heard): readonly Note[] => {
  const count = chosen(next);

  if (count > 0) {
    return [
      note(
        count < chosen(old)
          ? Cued.Drops.make({})
          : Cued.Picks.make({ step: clampStep(count - 1) })
      ),
    ];
  }

  if (Selection.isAttending.Consulting(next)) {
    const isSame =
      Selection.isAttending.Consulting(old) && old.card === next.card;

    return isSame
      ? []
      : [note(Cued.Picks.make({ step: 0 }), { card: next.card })];
  }

  return Selection.isAttending.Idle(old) ? [] : [note(Cued.Drops.make({}))];
};

/** What sounds when going from one screen to the next. */
export const between = (heard: Heard): readonly Note[] => {
  const { after } = heard;

  if (after.refused !== null) {
    return [note(Cued.Refuses.make({}), { card: after.refused })];
  }

  if (Change.isNewRound(heard)) {
    return Array.map(roundOf(after).table, ({ id }, index) =>
      arrival(id, index * Beats.DEAL_APART, heard.hasMotion)
    );
  }

  if (Change.goesBack(heard)) {
    return [note(Cued.TurnsBack.make({}))];
  }

  return Change.goesOn(heard) ? playing(heard) : attending(heard);
};
