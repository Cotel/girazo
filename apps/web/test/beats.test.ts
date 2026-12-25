import { assert, describe, it } from "@effect/vitest";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Round from "@girazo/rules/round";
import { Array, Effect, Option, Order, Predicate } from "effect";

import * as Beats from "../src/beats.ts";
import * as Selection from "../src/selection.ts";
import * as Session from "../src/session.ts";
import * as Soundtrack from "../src/sound/soundtrack.ts";
import * as Tally from "../src/tally.ts";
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
  isEphemeral: false,
  isLocked: false,
  kind,
  maybeFreeze: Option.none(),
  upright,
});

const withTable = (
  session: Session.Session,
  table: readonly Card.Card[],
  multiplier = 1
): Round.Round => ({ ...session.run.round, multiplier, table });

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

describe("when each thing happens", () => {
  it.effect("Flower counts the tilted cards, itself included", () =>
    Effect.gen(function* countsFlower() {
      const session = yield* open;

      const [scored] = scoresIn(
        arrange(withTable(session, table), [
          Happened.Turned({ card: id(0) }),
          Happened.Scored({ card: id(0), points: 3 }),
        ])
      );

      assert.deepStrictEqual(
        scored?.tally.maybeReason,
        Option.some(Tally.Reasons.Tilted.make({ amount: 3 }))
      );
      assert.strictEqual(scored?.tally.origins.length, 3);
      assert.strictEqual(scored?.at, Beats.LAND);
    })
  );

  it.effect("the count shown always adds up to the real points", () =>
    Effect.gen(function* tallyMatches() {
      const session = yield* open;

      for (const card of [id(0), id(3)]) {
        for (const multiplier of [1, 2, 4]) {
          const before = withTable(session, table, multiplier);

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
          assert.strictEqual(scored?.multiplier, multiplier);
          assert.strictEqual(
            Tally.subtotal(scored.tally, scored.tally.origins.length) *
              multiplier,
            scored?.points
          );
        }
      }
    })
  );

  it.effect("a move is understood after its whole figure is seen", () =>
    Effect.gen(function* understoodLater() {
      const session = yield* open;

      const beats = arrange(withTable(session, table, 2), [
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

  it.effect("each paid straightening shows a higher price", () =>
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

  it.effect("Bow straightens without showing a price", () =>
    Effect.gen(function* noPrice() {
      const session = yield* open;
      const bow = [cardOf(0, "Arch", true), cardOf(1, "Star", false)];

      const beats = arrange(withTable(session, bow), [
        Happened.Turned({ card: id(0) }),
        Happened.Straightened({ card: id(1) }),
      ]);

      assert.deepStrictEqual(
        Array.map(
          Array.filter(beats, Beating.$is("Straightens")),
          ({ price }) => price
        ),
        [0]
      );
    })
  );

  it.effect("the longest count, with its x2, fits in one second", () =>
    Effect.gen(function* staysShort() {
      const session = yield* open;

      const crowd = Array.makeBy(9, (index) =>
        cardOf(index, "Flower", index === 0)
      );

      const beats = arrange(withTable(session, crowd, 2), [
        Happened.Turned({ card: id(0) }),
        Happened.Scored({ card: id(0), points: 22 }),
      ]);

      assert.isBelow(Beats.lastAt(beats), 1);
    })
  );

  it.effect(
    "the scoreboard changes when the figure lands or, without a flight, when it is seen",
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

  it.effect("each card used in the turn climbs a step", () =>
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

describe("what sounds", () => {
  it.effect(
    "Flower counts each card and then sounds its bonus as one step",
    () =>
      Effect.gen(function* flowerBonus() {
        const session = yield* open;

        const round = withTable(session, Array.take(table, 3));
        const before = quiet({ ...session, run: { ...session.run, round } });

        const played = Option.getOrThrow(
          Session.play(before.session, cases.Turn.make({ card: id(0) }))
        );

        const after = {
          ...quiet(played.session),
          happenings: played.happenings,
        };

        const count = Tally.of(round, id(0));

        assert.deepStrictEqual(
          Array.map(count.origins, ({ points }) => points),
          [1, 1, 1, 2]
        );
        assert.deepStrictEqual(
          Array.filter(
            hearing(after, before),
            (cue) => cue === "Counts" || cue === "Scores"
          ),
          ["Counts", "Counts", "Counts", "Scores"]
        );
      })
  );

  it.effect(
    "Moon counts what held each card, ice or lock, upright or not",
    () =>
      Effect.gen(function* moonCount() {
        const session = yield* open;

        const round = withTable(session, [
          cardOf(0, "Moon", true),
          Card.freeze(cardOf(1, "Eye", true), { through: 1 }),
          Card.lock(cardOf(2, "Spring", false)),
        ]);

        const count = Tally.of(round, id(0));

        assert.deepStrictEqual(count.origins, [
          { card: id(0), points: 2 },
          { card: id(1), points: 2 },
          { card: id(2), points: 2 },
        ]);
        assert.deepStrictEqual(
          count.maybeReason,
          Option.some(Tally.Reasons.Freed.make({ amount: 2 }))
        );
        assert.deepStrictEqual(
          Tally.of({ ...round, edition: "Current" }, id(0)).maybeReason,
          Option.some(Tally.Reasons.Thawed.make({ amount: 2 }))
        );
      })
  );

  it.effect("on dealing, each card sounds when it lands or appears", () =>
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

  it.effect("tilting sounds, and so does undoing, but differently", () =>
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

  it.effect("a card that cannot be used says so", () =>
    Effect.gen(function* refusalSounds() {
      const session = yield* open;
      const before = quiet(session);

      assert.deepStrictEqual(hearing({ ...before, refused: id(0) }, before), [
        "Refuses",
      ]);
    })
  );

  it.effect("if nothing changes, nothing sounds", () =>
    Effect.gen(function* staysQuiet() {
      const session = yield* open;
      const before = quiet(session);

      assert.deepStrictEqual(hearing(before, before), []);
    })
  );
});

describe("Wind and Spring payouts", () => {
  it.effect(
    "Wind taps its target before scoring and collects its own end bonus",
    () =>
      Effect.gen(function* windPayout() {
        const session = yield* open;

        const before = withTable(session, [
          cardOf(0, "Wind", true),
          cardOf(1, "Star", true),
        ]);

        const beats = arrange(before, [
          Happened.Turned({ card: id(0) }),
          Happened.Turned({ card: id(1) }),
          Happened.Scored({ card: id(0), points: 6 }),
        ]);

        assert.deepStrictEqual(
          Array.map(beats, ({ at }) => at),
          [0, Beats.APART, Beats.LAND + Beats.APART]
        );

        const closing = withTable(session, [
          cardOf(0, "Wind", false),
          cardOf(1, "Eye", true),
        ]);

        const bonuses = scoresIn(
          arrange(closing, Round.endBonuses(closing), [cases.EndTurn.make({})])
        );

        assert.deepStrictEqual(
          Array.map(bonuses, ({ points, tally }) => [points, tally]),
          [
            [1, Tally.atTurnEnd(closing, id(0))],
            [3, Tally.atTurnEnd(closing, id(1))],
          ]
        );
      })
  );

  it.effect(
    "each Cherry arms its x2 once it lands, though it scores nothing",
    () =>
      Effect.gen(function* armsCherry() {
        const session = yield* open;

        const cherries = [
          cardOf(0, "Cherry", true),
          cardOf(1, "Cherry", false),
        ];

        const before = withTable(session, cherries, 2);
        const beats = arrange(before, [Happened.Turned({ card: id(0) })]);

        assert.deepStrictEqual(
          Beats.arming({ ...before, multiplier: 4 }, beats),
          Option.some(id(0))
        );
        assert.strictEqual(
          Beats.armsAt(beats, Beats.LAND),
          Beats.LAND + Beats.ARM
        );
        assert.isTrue(Option.isNone(Beats.arming(before, [])));
      })
  );

  it.effect("in the older games Spring leaves Cherry for Mouth", () =>
    Effect.gen(function* springPayout() {
      const session = yield* open;

      const before = withTable(
        session,
        [cardOf(0, "Mouth", true), cardOf(1, "Spring", false)],
        2
      );

      const beats = arrange(before, [
        Happened.Turned({ card: id(0) }),
        Happened.Straightened({ card: id(1) }),
        Happened.Scored({ card: id(1), points: 4 }),
        Happened.Scored({ card: id(0), points: 8 }),
      ]);

      const scores = scoresIn(beats);
      assert.deepStrictEqual(
        Array.map(scores, ({ multiplier, tally }) => [multiplier, tally]),
        [
          [1, Tally.onReturn(before, id(1))],
          [2, Tally.fixed],
        ]
      );
      assert.isTrue(Option.isNone(Beats.arming(before, Array.take(beats, 3))));
      assert.isAbove(
        Option.getOrThrow(Array.last(scores)).at,
        Option.getOrThrow(Array.head(scores)).at
      );
    })
  );
});

/** Plays the moves for real on a table laid out by hand. */
const played = (
  session: Session.Session,
  before: Round.Round,
  moves: readonly Move.Move[]
) => {
  const { happenings } = Option.getOrThrow(
    Session.playAll(
      { ...session, run: { ...session.run, round: before } },
      moves
    )
  );

  return arrange(before, happenings, moves);
};

/** Cherry waiting to double what comes next, and the first card up. */
const waiting = (
  session: Session.Session,
  kinds: readonly [Card.Kind, ...Card.Kind[]]
): Round.Round => ({
  ...withTable(
    session,
    Array.map(kinds, (kind, index) => cardOf(index, kind, index === 0)),
    2
  ),
  arrivals: kinds.length,
  edition: "Current",
  points: 9,
});

describe("points for standing up, with Cherry waiting", () => {
  const { Aim, Straighten, Turn } = cases;

  it.effect("Yoyo is seen standing up before Top counts it", () =>
    Effect.gen(function* countsFollower() {
      const session = yield* open;
      const before = waiting(session, ["Arch", "Top", "Yoyo"]);

      const beats = played(session, before, [
        Turn.make({ card: id(0) }),
        Aim.make({ target: id(1) }),
      ]);

      assert.deepStrictEqual(
        Array.map(beats, ({ _tag, card }) => [_tag, card]),
        [
          ["Turns", id(0)],
          ["Straightens", id(1)],
          ["Rebounds", id(2)],
          ["Scores", id(1)],
        ]
      );
      assert.deepStrictEqual(
        Array.map(beats, ({ at }) => at),
        Array.sort(
          Array.map(beats, ({ at }) => at),
          Order.Number
        )
      );

      const [scored] = scoresIn(beats);

      assert.deepStrictEqual(scored?.tally.origins, [
        { card: id(1), points: Round.TOP_POINTS },
        { card: id(2), points: Round.TOP_POINTS },
      ]);
      assert.strictEqual(scored?.multiplier, 2);
      assert.strictEqual(scored?.points, 2 * 2 * Round.TOP_POINTS);
    })
  );

  it.effect("Key and the card it straightens show the same x2", () =>
    Effect.gen(function* doublesBoth() {
      const session = yield* open;
      const before = waiting(session, ["Key", "Spring"]);

      const scores = scoresIn(
        played(session, before, [
          Turn.make({ card: id(0) }),
          Straighten.make({ payWith: [], target: id(1) }),
        ])
      );

      assert.deepStrictEqual(
        Array.map(scores, ({ card, multiplier, points }) => [
          card,
          multiplier,
          points,
        ]),
        [
          [id(1), 2, 2 * 4],
          [id(0), 2, 2 * 2],
        ]
      );
    })
  );

  it.effect("Flame pays, moves every card and then shows it on both", () =>
    Effect.gen(function* doublesBothCards() {
      const session = yield* open;

      const before = {
        ...waiting(session, ["RedArrows", "Spring", "Top", "Yoyo", "Bell"]),
        points: 3,
      };

      const beats = played(session, before, [
        Turn.make({ card: id(0) }),
        Straighten.make({ payWith: [], target: id(1) }),
        Straighten.make({ payWith: [], target: id(2) }),
      ]);

      const times = Array.map(beats, ({ at }) => at);
      const [spring, top] = scoresIn(beats);

      assert.deepStrictEqual(
        Array.map(beats, ({ _tag, card }) => [_tag, card]),
        [
          ["Turns", id(0)],
          ["Loses", id(0)],
          ["Straightens", id(1)],
          ["Straightens", id(2)],
          ["Rebounds", id(3)],
          ["Scores", id(1)],
          ["Scores", id(2)],
          ["Reacts", id(4)],
        ]
      );
      assert.deepStrictEqual(times, Array.sort(times, Order.Number));
      assert.deepStrictEqual(
        Array.map(scoresIn(beats), ({ multiplier, points }) => [
          multiplier,
          points,
        ]),
        [
          [2, 2 * 4],
          [2, 2 * 6],
        ]
      );

      // All three points go at once, and no figure starts over another.
      assert.strictEqual(
        Array.findFirst(beats, Beating.$is("Loses")).pipe(
          Option.getOrThrow,
          ({ points }) => points
        ),
        3
      );
      assert.isAbove(
        top?.at ?? 0,
        spring === undefined
          ? Number.POSITIVE_INFINITY
          : Beats.settlesAt(spring)
      );
    })
  );

  it.effect("Top does not count what Mouth took away to straighten it", () =>
    Effect.gen(function* countsWhoStays() {
      const session = yield* open;

      const { table: laid, ...round } = waiting(session, [
        "Mouth",
        "Top",
        "Star",
        "Eye",
      ]);

      const before = {
        ...round,
        table: Array.map(laid, (card) =>
          card.kind === "Top" ? card : { ...card, upright: true }
        ),
      };

      const [scored] = scoresIn(
        played(session, before, [
          Turn.make({ card: id(0) }),
          Straighten.make({ payWith: [id(2)], target: id(1) }),
        ])
      );

      assert.deepStrictEqual(scored?.tally.origins, [
        { card: id(1), points: Round.TOP_POINTS },
        { card: id(3), points: Round.TOP_POINTS },
      ]);
      assert.strictEqual(scored?.points, 2 * 2 * Round.TOP_POINTS);
    })
  );
});

const eatersIn = (beats: readonly Beats.Beat[]) =>
  Array.map(Array.filter(beats, Beating.$is("Leaves")), ({ card, eater }) => [
    card,
    eater,
  ]);

const upright = (amount: number) =>
  Option.some(Tally.Reasons.Upright.make({ amount }));

describe("cards that come, go and count", () => {
  const { Aim, EndTurn, Straighten, Turn } = cases;

  it.effect("Bubble is gone before its cards arrive", () =>
    Effect.gen(function* burstsFirst() {
      const session = yield* open;

      const before: Round.Round = {
        ...withTable(session, [cardOf(0, "Bubble", true)]),
        arrivals: 1,
        drawPile: ["Star", "Eye"],
      };

      const beats = played(session, before, [Turn.make({ card: id(0) })]);

      const left = Option.getOrThrow(
        Array.findFirst(beats, Beating.$is("Leaves"))
      );

      const arrivals = Array.filter(beats, Beating.$is("Arrives"));

      assert.strictEqual(left.eater, id(0));
      assert.deepStrictEqual(
        Array.map(arrivals, ({ card }) => card),
        [id(1), id(2)]
      );
      assert.isTrue(Array.every(arrivals, ({ at }) => at > left.at));
    })
  );

  it.effect("Spark puts down its Star, whatever Butterfly cloned before", () =>
    Effect.gen(function* ownStar() {
      const session = yield* open;

      const before: Round.Round = {
        ...withTable(session, [
          cardOf(0, "Spark", true),
          cardOf(1, "Eye", true),
        ]),
        arrivals: 2,
      };

      const { happenings } = Option.getOrThrow(
        Session.play(
          { ...session, run: { ...session.run, round: before } },
          Turn.make({ card: id(0) })
        )
      );

      const beats = arrange(before, happenings, [
        Aim.make({ target: id(1) }),
        Turn.make({ card: id(0) }),
      ]);

      const star = Option.getOrThrow(
        Array.findFirst(beats, Beating.$is("Clones"))
      );

      assert.deepStrictEqual([star.card, star.model], [id(2), id(0)]);
      assert.deepStrictEqual(
        Array.map(scoresIn(beats), ({ points }) => points),
        [2]
      );
    })
  );

  it.effect(
    "what Broom removes leaves by itself, and what Mouth does not",
    () =>
      Effect.gen(function* whoEats() {
        const session = yield* open;

        const swept = played(
          session,
          withTable(session, [
            cardOf(0, "Broom", true),
            cardOf(1, "Star", false),
          ]),
          [Turn.make({ card: id(0) }), Aim.make({ target: id(1) })]
        );

        const eaten = played(
          session,
          withTable(session, [
            cardOf(0, "Mouth", true),
            cardOf(1, "Star", false),
            cardOf(2, "Eye", false),
          ]),
          [
            Turn.make({ card: id(0) }),
            Straighten.make({ payWith: [id(1)], target: id(2) }),
          ]
        );

        assert.deepStrictEqual(eatersIn(swept), [[id(1), id(1)]]);
        assert.deepStrictEqual(eatersIn(eaten), [[id(1), id(0)]]);
        assert.deepStrictEqual(
          Array.map(scoresIn(swept), ({ points }) => points),
          [7]
        );
      })
  );

  it.effect("Heron, Trident and Top say what they counted", () =>
    Effect.gen(function* laterPoints() {
      const session = yield* open;

      const closing: Round.Round = {
        ...withTable(session, [
          cardOf(0, "Heron", true),
          cardOf(1, "Star", true),
          cardOf(2, "Eye", false),
          cardOf(3, "Trident", false),
          cardOf(4, "Top", true),
        ]),
        edition: "Current",
        price: 3,
      };

      const bonuses = scoresIn(
        arrange(closing, Round.endBonuses(closing), [EndTurn.make({})])
      );

      assert.deepStrictEqual(
        Array.map(bonuses, ({ card, points, tally }) => [
          card,
          points,
          tally.maybeReason,
        ]),
        [
          [
            id(0),
            2 + 5,
            Option.some(
              Tally.Reasons.Accompanied.make({ amount: 2, extra: 5 })
            ),
          ],
          [id(3), 5, Option.some(Tally.Reasons.Price.make({ price: 3 }))],
        ]
      );

      assert.strictEqual(
        Tally.subtotal(bonuses[0]?.tally ?? Tally.fixed, 9),
        bonuses[0]?.points
      );

      const older: Round.Round = { ...closing, edition: "BeforeReturns" };

      const [alone] = scoresIn(
        arrange(older, Round.endBonuses(older), [EndTurn.make({})])
      );

      assert.strictEqual(alone?.points, 2);
      assert.deepStrictEqual(alone?.tally.maybeReason, upright(2));

      const spinning = {
        ...withTable(session, [
          cardOf(0, "RedArrows", true),
          cardOf(1, "Top", false),
          cardOf(2, "Star", true),
          cardOf(3, "Star", true),
          cardOf(4, "Star", true),
          cardOf(5, "Star", true),
        ]),
        points: 1,
      };

      const [returned] = scoresIn(
        played(session, spinning, [
          Turn.make({ card: id(0) }),
          Straighten.make({ payWith: [], target: id(1) }),
        ])
      );

      assert.strictEqual(returned?.points, 6);
      assert.deepStrictEqual(returned?.tally.maybeReason, upright(3));
      assert.strictEqual(
        Tally.subtotal(returned?.tally ?? Tally.fixed, 9),
        returned?.points
      );
    })
  );
});

const reactionsIn = Array.filter(Beating.$is("Reacts"));

describe("cards that react to others", () => {
  const { Aim, Straighten, StraightenFree, Turn } = cases;

  it.effect("react once to the whole activation, after it is seen", () =>
    Effect.gen(function* reactsOnce() {
      const session = yield* open;

      const before: Round.Round = {
        ...withTable(session, [
          cardOf(0, "RedArrows", true),
          cardOf(1, "Bell", false),
          cardOf(2, "Lantern", true),
          cardOf(3, "Star", false),
          cardOf(4, "Eye", false),
        ]),
        points: 3,
      };

      const beats = played(session, before, [
        Turn.make({ card: id(0) }),
        Straighten.make({ payWith: [], target: id(3) }),
        Straighten.make({ payWith: [], target: id(4) }),
      ]);

      const reacted = reactionsIn(beats);
      const others = Array.filter(beats, Predicate.not(Beating.$is("Reacts")));

      assert.deepStrictEqual(
        Array.map(reacted, ({ card, points, tally }) => [
          card,
          points,
          tally.maybeReason,
        ]),
        [
          [id(2), 1, Option.some(Tally.Reasons.Tilted.make({ amount: 1 }))],
          [id(1), 2, Option.some(Tally.Reasons.StoodUp.make({ amount: 2 }))],
        ]
      );
      assert.isTrue(
        Array.every(
          reacted,
          ({ at }) => at > Beats.lastAt(others) && at > Beats.LAND
        )
      );
      assert.isAtLeast(
        Beats.allPaidAt(beats, true),
        Math.max(...Array.map(reacted, (beat) => Beats.paidAt(beat, true)))
      );
    })
  );

  it.effect("Yoyo stands up after the free card, and Bell counts both", () =>
    Effect.gen(function* followsFree() {
      const session = yield* open;

      const before: Round.Round = {
        ...withTable(session, [
          cardOf(0, "Star", false),
          cardOf(1, "Yoyo", false),
          cardOf(2, "Bell", true),
        ]),
        phase: Round.PhaseSchema.cases.ChoosingFree.make({
          maybeArrived: Option.none(),
        }),
      };

      const beats = played(session, before, [
        StraightenFree.make({ target: id(0) }),
      ]);

      assert.deepStrictEqual(
        Array.map(beats, ({ _tag, card }) => [_tag, card]),
        [
          ["Straightens", id(0)],
          ["Rebounds", id(1)],
          ["Reacts", id(2)],
        ]
      );
      assert.deepStrictEqual(
        Array.map(beats, ({ at }) => at),
        Array.sort(
          Array.map(beats, ({ at }) => at),
          Order.Number
        )
      );
      assert.strictEqual(reactionsIn(beats)[0]?.points, 2);
    })
  );

  it.effect("Igloo counts what Spider freezes", () =>
    Effect.gen(function* countsIce() {
      const session = yield* open;

      const before: Round.Round = {
        ...withTable(session, [
          cardOf(0, "Spider", true),
          cardOf(1, "Igloo", true),
          cardOf(2, "Star", true),
        ]),
        edition: "Current",
      };

      const [reacted] = reactionsIn(
        played(session, before, [
          Turn.make({ card: id(0) }),
          Aim.make({ target: id(2) }),
        ])
      );

      assert.strictEqual(reacted?.points, 4);
      assert.deepStrictEqual(
        reacted?.tally.maybeReason,
        Option.some(Tally.Reasons.Froze.make({ amount: 1 }))
      );
    })
  );

  it.effect("Lightning counts the cards of the turn, also those gone", () =>
    Effect.gen(function* countsTurned() {
      const session = yield* open;

      const before: Round.Round = {
        ...withTable(
          session,
          [
            cardOf(0, "Lightning", true),
            cardOf(1, "Star", false),
            cardOf(2, "Eye", false),
          ],
          2
        ),
        edition: "Current",
        // Used before, and one that left the table.
        turnedCards: [id(0), id(1), id(7)],
      };

      const [scored] = scoresIn(
        played(session, before, [Turn.make({ card: id(0) })])
      );

      assert.strictEqual(scored?.points, 2 * (3 + 3));
      assert.deepStrictEqual(scored?.tally, {
        maybeReason: Option.some(
          Tally.Reasons.TiltedBefore.make({ amount: 3 })
        ),
        origins: [
          { card: id(0), points: 3 },
          { card: id(0), points: 1 },
          { card: id(1), points: 1 },
          { card: id(0), points: 1 },
        ],
      });
    })
  );

  it.effect("Top counts the Yoyo that stood up just before it", () =>
    Effect.gen(function* countsYoyo() {
      const session = yield* open;

      const before: Round.Round = {
        ...withTable(session, [
          cardOf(0, "RedArrows", true),
          cardOf(1, "Star", false),
          cardOf(2, "Top", false),
          cardOf(3, "Yoyo", false),
        ]),
        points: 9,
      };

      const [scored] = scoresIn(
        played(session, before, [
          Turn.make({ card: id(0) }),
          Straighten.make({ payWith: [], target: id(1) }),
          Straighten.make({ payWith: [], target: id(2) }),
        ])
      );

      assert.strictEqual(scored?.points, 4);
      assert.strictEqual(
        Tally.subtotal(scored?.tally ?? Tally.fixed, 9),
        scored?.points
      );
    })
  );
});
