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
import * as Viewer from "./viewer.ts";

const landing = () => (Motion.isReduced() ? Beats.LAND_STILL : Beats.LAND);

/** Qué ha cambiado, y cuándo se ve y se oye cada cosa. */
const tellFrom = (after: View.View, before: View.View): Table.Told => {
  const change = { after, before };

  const goesOn = Change.goesOn(change) && !Change.isNewRound(change);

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
  };
};

/** Cuánto se abre el sonido hacia el lado de la carta. */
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
  // El lienzo no espera a las letras por sí solo: sin esto, las cartas se
  // pintarían con otra. Si la letra falla, se juega con la del sistema.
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

  const hud = Hud.make({ ask, setTableVisible: table.setVisible });
  // Después de los demás: añade lo suyo a las ventanas que ya montaron.
  const coach = Coach.make(ask);
  const progressDialog = ProgressDialog.make();
  const viewer = Viewer.make({ ask, slotOf: table.slotOf });
  const agenda = Agenda.make();

  const panOf = (id: Card.Id) =>
    ((table.slotOf(id).x / globalThis.innerWidth) * 2 - 1) * WIDTH;

  const hands = Hands.make({
    ask,
    host,
    onLook: (card) => {
      speaker.play(Cued.Looks.make({}), { level: 1, pan: panOf(card) });
    },
    table,
    viewer,
  });

  const settingsDialog = SettingsDialog.make({
    change: changeSettings,
    playSample: () => {
      speaker.play(Cued.Scores.make({ step: 2, weight: 1 }), {
        level: 1,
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

  /** Con teclado, el foco sigue el camino: carta, opción, cartas, confirmar. */
  const guideFocus = (
    { attention, session }: View.View,
    wasInViewer: boolean
  ) => {
    const { round } = session.run;

    Selection.AttentionSchema.match(attention, {
      Choosing: ({ plan }) => {
        if (Option.isSome(Selection.readyMoves(round, attention))) {
          hud.focusPrimary();
        } else if (wasInViewer) {
          const [next] = Selection.candidates(round, plan);

          hands.focusCard(next ?? plan.source);
        }
      },
      Consulting: () => {
        viewer.focusFirst();
      },
      Idle: () => {
        if (wasInViewer) {
          Option.match(maybeConsulted, {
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
      land: landing(),
    });

    agenda.add(
      Array.map(notes, ({ at, cue, level, maybeCard }) => {
        // La carta puede haberse ido cuando le toque sonar.
        const pan = Option.match(maybeCard, { onNone: () => 0, onSome: panOf });

        return {
          act: () => {
            speaker.play(cue, { level, pan });
          },
          at,
        };
      })
    );
  };

  let maybeConsulted: Option.Option<Card.Id> = Option.none();

  return {
    showSettings: settingsDialog.show,
    render: (view: View.View) => {
      const wasInViewer = viewer.hasFocus();

      const isByKeyboard =
        document.activeElement?.matches(
          ".hand:focus-visible, #viewer :focus-visible"
        ) === true;

      const told = Option.match(maybeShown, {
        onNone: () => ({
          beats: [],
          goesBack: false,
          goesOn: false,
          isNewRound: true,
        }),
        onSome: (before) => tellFrom(view, before),
      });

      table.render(view, told);
      hands.render(view);
      scoreboard.render(view, { beats: told.beats, owed: table.owed() });
      hud.render(view, told);
      coach.render(view, told);
      progressDialog.render(view);
      viewer.render(view);

      Option.map(maybeShown, (before) => {
        playNotes(view, before, told);
      });
      maybeShown = Option.some(view);

      if (isByKeyboard) {
        guideFocus(view, wasInViewer);
      }

      maybeConsulted = Selection.isAttending.Consulting(view.attention)
        ? Option.some(view.attention.card)
        : Option.none();
    },
  };
};
