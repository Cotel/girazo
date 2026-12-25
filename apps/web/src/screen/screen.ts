import type * as Card from "@girazo/rules/card";
import { Array, Option } from "effect";

import * as Beats from "../beats.ts";
import * as Change from "../change.ts";
import * as Selection from "../selection.ts";
import type * as Settings from "../settings.ts";
import { Cued } from "../sound/cue.ts";
import * as Soundtrack from "../sound/soundtrack.ts";
import type { Speaker } from "../sound/speaker.ts";
import type * as View from "../view.ts";
import * as Agenda from "./agenda.ts";
import * as Coach from "./coach.ts";
import { byId } from "./element.ts";
import * as Hands from "./hands.ts";
import * as Hud from "./hud.ts";
import * as Keyboard from "./keyboard.ts";
import * as Motion from "./motion.ts";
import * as ProgressDialog from "./progress-dialog.ts";
import * as Scoreboard from "./scoreboard.ts";
import * as SettingsDialog from "./settings-dialog.ts";
import * as Table from "./table.ts";
import * as TiltButton from "./tilt-button.ts";
import * as Viewer from "./viewer.ts";

const landing = () => (Motion.isReduced() ? Beats.LAND_STILL : Beats.LAND);

/** What has changed, and when each thing is seen and heard. */
const tellFrom = (after: View.View, before: View.View): Table.Told => {
  const change = { after, before };

  const goesOn =
    Change.goesOn(change) &&
    !Change.isNewRound(change) &&
    !Change.staysBetweenRounds(change);

  const beats = goesOn
    ? Beats.arrange({
        before: before.session.run.round,
        happenings: after.happenings,
        land: landing(),
        moves: after.session.game.moves,
      })
    : [];

  return {
    beats,
    goesBack: Change.goesBack(change),
    goesOn,
    isNewRound: Change.isNewRound(change),
    land: landing(),
  };
};

/** How far the sound pans towards the card's side. */
const WIDTH = 0.35;

export const make = async ({
  ask,
  changeSettings,
  speaker,
}: {
  ask: (intent: View.Intent) => void;
  changeSettings: (change: Settings.Change) => void;
  speaker: Speaker;
}) => {
  // The canvas does not wait for fonts by itself: without this, the cards would
  // be painted with another one. If the font fails, the system's is used.
  await Promise.allSettled([
    document.fonts.load('58px "Permanent Marker"'),
    document.fonts.load('600 58px "Rubik"'),
  ]);

  const host = byId("table");

  const scoreboard = Scoreboard.make();

  const table = await Table.make({
    area: () => host.getBoundingClientRect(),
    host: byId("ink"),
    scoreboard,
  });

  const progressDialog = ProgressDialog.make(ask);

  const viewer = Viewer.make({ ask, slotOf: table.slotOf });

  const tiltButton = TiltButton.make(ask);

  const hud = Hud.make({
    ask,
    openProgress: progressDialog.open,
    setTableVisible: table.setVisible,
    viewer,
  });

  // After the others: it adds its own to the dialogs they have set up.
  const coach = Coach.make(ask);
  const agenda = Agenda.make();

  const panOf = (id: Card.Id) =>
    ((table.slotOf(id).x / globalThis.innerWidth) * 2 - 1) * WIDTH;

  const hands = Hands.make({
    ask,
    host,
    onLook: (card) => {
      speaker.play(Cued.Looks.make({}), { pan: panOf(card) });
    },
    table,
    viewer,
  });

  const settingsDialog = SettingsDialog.make({
    change: changeSettings,
    playSample: () => {
      speaker.play(Cued.Scores.make({ step: 2, weight: 1 }), {
        pan: 0,
      });
    },
  });

  Keyboard.listen({ ask, hands });

  new ResizeObserver(() => {
    globalThis.requestAnimationFrame(() => {
      table.relayout();
      hands.place();
    });
  }).observe(host);

  /**
   * With the keyboard, focus follows the path: card, option, cards, confirm.
   */
  const guideFocus = (
    { attention, session }: View.View,
    {
      maybeBefore,
      wasOnCopy,
    }: {
      readonly maybeBefore: Option.Option<View.View>;
      /** On something about a card that is gone once it is pressed. */
      readonly wasOnCopy: boolean;
    }
  ) => {
    const { round } = session.run;

    const maybeLeft = Option.flatMap(maybeBefore, (before) =>
      Selection.cardAttended(before.attention)
    );

    const wasChoosing = Option.exists(maybeBefore, (before) =>
      Selection.isAttending.Choosing(before.attention)
    );

    const isSameGame = Option.exists(
      maybeBefore,
      (before) => before.session === session
    );

    Selection.AttentionSchema.match(attention, {
      Choosing: ({ plan }) => {
        if (Option.isSome(Selection.readyMoves(round, attention))) {
          hud.focusPrimary();
        } else if (!wasChoosing) {
          const [next] = Selection.candidates(round, plan);

          hands.focusCard(next ?? plan.source);
        }
      },
      Consulting: () => {
        viewer.focusFirst();
      },
      Idle: () => {
        // Left on cancel, the next Enter would end the turn.
        if (wasOnCopy || (wasChoosing && isSameGame)) {
          Option.match(maybeLeft, {
            onNone: () => {
              hands.focusAt(0);
            },
            onSome: hands.focusCard,
          });
        }
      },
    });
  };

  let maybeShown: Option.Option<View.View> = Option.none();

  const playNotes = (after: View.View, before: View.View, told: Table.Told) => {
    if (told.goesBack || told.isNewRound) {
      agenda.cut();
    }

    if (Array.isReadonlyArrayNonEmpty(told.beats)) {
      agenda.hurry();
    }

    const notes = Soundtrack.between({
      after,
      beats: told.beats,
      before,
      hasMotion: !Motion.isReduced(),
      land: told.land,
    });

    agenda.add(
      Array.map(notes, ({ at, cue, maybeCard }) => {
        // The card may be gone by the time its sound is due.
        const pan = Option.match(maybeCard, { onNone: () => 0, onSome: panOf });

        return {
          act: () => {
            speaker.play(cue, { pan });
          },
          at,
        };
      })
    );
  };

  return {
    showSettings: settingsDialog.show,
    render: (view: View.View) => {
      const maybeBefore = maybeShown;
      const wasOnCopy = viewer.hasFocus() || tiltButton.hasFocus();

      const isByKeyboard =
        document.activeElement?.matches(
          ".hand:focus-visible, #viewer :focus-visible, #tilt:focus-visible, #actions :focus-visible"
        ) === true;

      const told = Option.match(maybeShown, {
        onNone: () => ({
          beats: [],
          goesBack: false,
          goesOn: false,
          isNewRound: true,
          land: landing(),
        }),
        onSome: (before) => tellFrom(view, before),
      });

      table.render(view, told);
      hands.render(view);
      tiltButton.render(view);
      scoreboard.render(view, { ...told, owed: table.owed() });
      hud.render(view, told);
      coach.render(view, told);
      progressDialog.render(view);
      viewer.render(view);

      Option.map(maybeShown, (before) => {
        playNotes(view, before, told);
      });
      maybeShown = Option.some(view);

      if (isByKeyboard) {
        guideFocus(view, { maybeBefore, wasOnCopy });
      }
    },
  };
};
