import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Effect, Option } from "effect";

import * as Beats from "../src/beats.ts";
import * as Selection from "../src/selection.ts";
import * as Session from "../src/session.ts";
import * as Soundtrack from "../src/sound/soundtrack.ts";
import type * as View from "../src/view.ts";

const { Beating } = Beats;

const { Happened } = Round;

const { cases } = Move.MoveSchema;

const id = (index: number) => Card.IdSchema.make(index);

const cardOf = (
  index: number,
  kind: Card.Kind,
  upright: boolean
): Card.Card => ({
  id: id(index),
  isClone: false,
  kind,
  maybeFreeze: Option.none(),
  upright,
});

const withTable = (
  session: Session.Session,
  table: readonly Card.Card[],
  isDoubling = false
): Round.Round => ({ ...session.run.round, isDoubling, table });

const table = [
  cardOf(0, "Flower", true),
  cardOf(1, "Star", false),
  cardOf(2, "Star", false),
  cardOf(3, "Mountain", true),
  cardOf(4, "Eye", true),
];

const open = Session.resume(Option.some({ game: { moves: [], seed: 7 } }));

const scoresIn = Array.filter(Beating.$is("Scores"));

const quiet = (session: Session.Session): View.View => ({
  attention: Selection.idle,
  happenings: [],
  maybeLesson: Option.none(),
  refused: null,
  session,
});

const arrange = (
  before: Round.Round,
  happenings: readonly Round.Happening[],
  moves: readonly Move.Move[] = [cases.Turn.make({ card: id(0) })]
) => Beats.arrange({ before, happenings, land: Beats.LAND, moves });

const reasons = (beats: readonly Beats.Beat[]) =>
  Array.map(Array.filter(beats, Beating.$is("Loses")), ({ reason }) => reason);

describe("cuándo pasa cada cosa", () => {
  it.effect("la Flor cuenta sus giradas, ella incluida", () =>
    Effect.gen(function* countsFlower() {
      const session = yield* open;

      const [scored] = scoresIn(
        arrange(withTable(session, table), [
          Happened.Turned({ card: id(0) }),
          Happened.Scored({ card: id(0), points: 3 }),
        ])
      );

      assert.strictEqual(scored?.tally.reason, "3 giradas");
      assert.strictEqual(scored?.tally.origins.length, 3);
      assert.strictEqual(scored?.at, Beats.LAND);
    })
  );

  it.effect("la cuenta que se enseña da siempre los puntos de verdad", () =>
    Effect.gen(function* tallyMatches() {
      const session = yield* open;

      for (const card of [id(0), id(3)]) {
        for (const isDoubling of [false, true]) {
          const before = withTable(session, table, isDoubling);

          const { happenings } = Option.getOrThrow(
            Option.map(
              Session.play(
                { ...session, run: { ...session.run, round: before } },
                cases.Turn.make({ card })
              ),
              (played) => played
            )
          );

          const [scored] = scoresIn(arrange(before, happenings));

          assert.isDefined(scored);
          assert.strictEqual(scored?.isDoubled, isDoubling);
          assert.strictEqual(
            (scored?.tally.origins.length ?? 0) *
              (scored?.tally.unit ?? 0) *
              (isDoubling ? 2 : 1),
            scored?.points
          );
        }
      }
    })
  );

  it.effect("la jugada se entiende después de verse la cifra entera", () =>
    Effect.gen(function* understoodLater() {
      const session = yield* open;

      const beats = arrange(withTable(session, table, true), [
        Happened.Turned({ card: id(0) }),
        Happened.Scored({ card: id(0), points: 6 }),
      ]);

      const [scored] = scoresIn(beats);

      assert.isDefined(scored);
      assert.isAbove(
        Beats.understoodAt(beats),
        scored === undefined ? 0 : Beats.settlesAt(scored) + 0.5
      );
      assert.strictEqual(Beats.understoodAt([]), 0);
    })
  );

  it.effect("cada enderezar pagado enseña un precio más alto", () =>
    Effect.gen(function* pricesRise() {
      const session = yield* open;
      const before = { ...withTable(session, table), price: 2 };

      const beats = arrange(before, [
        Happened.Turned({ card: id(0) }),
        Happened.Straightened({ card: id(1) }),
        Happened.Straightened({ card: id(2) }),
      ]);

      assert.deepStrictEqual(
        Array.map(
          Array.filter(beats, Beating.$is("Straightens")),
          ({ price }) => price
        ),
        [2, 3]
      );
    })
  );

  it.effect("la cuenta más larga, con su x2, cabe en un segundo", () =>
    Effect.gen(function* staysShort() {
      const session = yield* open;

      const crowd = Array.makeBy(9, (index) =>
        cardOf(index, "Flower", index === 0)
      );

      const beats = arrange(withTable(session, crowd, true), [
        Happened.Turned({ card: id(0) }),
        Happened.Scored({ card: id(0), points: 18 }),
      ]);

      assert.isBelow(Beats.lastAt(beats), 1);
    })
  );

  it.effect(
    "el marcador cambia al llegar la cifra, y sin viaje, al verse",
    () =>
      Effect.gen(function* paysOnArrival() {
        const session = yield* open;

        const beats = arrange(withTable(session, table), [
          Happened.Turned({ card: id(0) }),
          Happened.Scored({ card: id(0), points: 3 }),
        ]);

        const [scored] = scoresIn(beats);

        assert.isDefined(scored);

        if (scored !== undefined) {
          assert.strictEqual(
            Beats.paidAt(scored, true),
            Beats.leavesAt(scored) + Beats.FLIGHT
          );
          assert.strictEqual(
            Beats.paidAt(scored, false),
            Beats.settlesAt(scored)
          );
        }

        assert.isAbove(Beats.understoodAt(beats), Beats.allPaidAt(beats, true));
      })
  );

  it.effect("la resta de una congelada dice por qué, y un pago no", () =>
    Effect.gen(function* explainsPenalty() {
      const session = yield* open;
      const before = withTable(session, table);

      assert.deepStrictEqual(
        reasons(
          arrange(
            before,
            [Happened.Penalized({ card: id(1), points: 2 })],
            [cases.EndTurn.make({})]
          )
        ),
        ["congelada en el turno 4"]
      );
      assert.deepStrictEqual(
        reasons(
          arrange(before, [
            Happened.Turned({ card: id(0) }),
            Happened.Spent({ card: id(0), points: 1 }),
          ])
        ),
        [""]
      );
    })
  );

  it.effect("cada carta usada en el turno sube un peldaño", () =>
    Effect.gen(function* climbs() {
      const session = yield* open;

      const first = Option.getOrThrow(
        Session.play(session, cases.Turn.make({ card: id(0) }))
      );

      assert.strictEqual(Beats.streak(first.session.game.moves), 1);
      assert.strictEqual(
        Beats.streak([...first.session.game.moves, cases.EndTurn.make({})]),
        0
      );
    })
  );
});

const hearing = (after: View.View, before: View.View) =>
  Array.map(
    Soundtrack.between({
      after,
      beats: Array.isReadonlyArrayEmpty(after.happenings)
        ? []
        : arrange(
            before.session.run.round,
            after.happenings,
            after.session.game.moves
          ),
      before,
      hasMotion: true,
      land: Beats.LAND,
    }),
    ({ cue }) => cue._tag
  );

describe("lo que suena", () => {
  it.effect("al repartir, cada carta suena cuando cae o cuando aparece", () =>
    Effect.gen(function* dealsOneByOne() {
      const session = yield* open;

      const redealt = yield* Session.resume(
        Option.some({ game: { moves: [], seed: 8 } })
      );

      const first = quiet(session);
      const other = quiet(redealt);

      const heardAt = (hasMotion: boolean) =>
        Array.map(
          Soundtrack.between({
            after: other,
            beats: [],
            before: first,
            hasMotion,
            land: Beats.LAND,
          }),
          ({ at }) => at
        );

      const { table: dealt } = other.session.run.round;

      const appear = Array.map(
        dealt,
        (_card, index) => index * Beats.DEAL_APART
      );

      assert.deepStrictEqual(heardAt(false), appear);
      assert.isTrue(
        Array.every(heardAt(true), (at, index) => at > (appear[index] ?? 0))
      );
    })
  );

  it.effect("girar suena, y deshacer también, pero distinto", () =>
    Effect.gen(function* undoSounds() {
      const session = yield* open;
      const before = quiet(session);

      const played = Option.getOrThrow(
        Session.play(session, cases.Turn.make({ card: id(0) }))
      );

      const after = {
        ...quiet(played.session),
        happenings: played.happenings,
      };

      assert.includeMembers(hearing(after, before), ["Swings", "Slaps"]);
      assert.deepStrictEqual(hearing(before, after), ["TurnsBack"]);
    })
  );

  it.effect("una carta que no se puede usar lo dice", () =>
    Effect.gen(function* refusalSounds() {
      const session = yield* open;
      const before = quiet(session);

      assert.deepStrictEqual(hearing({ ...before, refused: id(0) }, before), [
        "Refuses",
      ]);
    })
  );

  it.effect("si no cambia nada, no suena nada", () =>
    Effect.gen(function* staysQuiet() {
      const session = yield* open;
      const before = quiet(session);

      assert.deepStrictEqual(hearing(before, before), []);
    })
  );
});
