import { assert, describe, it } from "@effect/vitest";
import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Move from "@girazo/rules/move";
import * as Run from "@girazo/rules/run";
import { Array, Effect, Option } from "effect";

import { catalogs } from "../src/language/catalogs.ts";
import * as Selection from "../src/selection.ts";
import * as Session from "../src/session.ts";
import * as Tutorial from "../src/tutorial.ts";

const { cases } = Move.MoveSchema;

const id = (position: number) => Card.IdSchema.make(position);

const star = id(0);
const flower = id(1);
const otherStar = id(2);
const flame = id(3);

const turn = (card: Card.Id) => cases.Turn.make({ card });

const endTurn = cases.EndTurn.make({});

const free = (target: Card.Id) => cases.StraightenFree.make({ target });

const playAll = (session: Session.Session, moves: readonly Move.Move[]) =>
  Option.getOrThrow(Session.playAll(session, moves)).session;

const start = Tutorial.begin(Option.none());

const linesAt = (
  session: Session.Session,
  {
    lesson = Tutorial.follow(start, session),
  }: {
    readonly lesson?: Tutorial.Lesson;
  } = {}
) =>
  Option.match(
    Tutorial.advise({
      attention: Selection.idle,
      canHover: true,
      lesson,
      session,
      words: catalogs.es,
    }),
    { onNone: () => "", onSome: ({ lines }) => Array.join(lines, " ") }
  );

const opening = [turn(star), turn(otherStar), turn(flower)];

describe("the tutorial", () => {
  it.effect("deals the cards the steps rely on", () =>
    Effect.gen(function* preparedDeal() {
      const { run } = yield* Tutorial.deal;

      assert.deepStrictEqual(
        [
          ...Array.map(run.round.table, ({ kind }) => kind),
          ...Array.take(run.round.drawPile, 3),
        ],
        ["Star", "Flower", "Star", "RedArrows", "Eye", "Eye"]
      );
    })
  );

  it.effect("suggests another order only if there was a better one", () =>
    Effect.gen(function* findOrder() {
      const session = yield* Tutorial.deal;

      const worse = playAll(session, [
        turn(star),
        turn(flower),
        turn(otherStar),
      ]);

      const best = playAll(session, opening);
      const undone = Option.getOrThrow(Session.undo(worse));

      assert.include(linesAt(worse), "Llevas 8. Puedes llegar a 11.");
      assert.include(linesAt(best), "11 puntos, el máximo.");
      assert.include(
        linesAt(undone, { lesson: Tutorial.follow(start, worse) }),
        "para el final"
      );
    })
  );

  it.effect("tells each idea on its turn", () =>
    Effect.gen(function* eachIdea() {
      const session = yield* Tutorial.deal;
      const second = playAll(session, [...opening, endTurn]);
      const playing = playAll(second, [free(flower)]);

      const straightening = Option.getOrThrow(
        Activation.moves(playing.run.round, {
          amount: 2,
          payWith: [],
          source: flame,
          targets: [star, otherStar],
        })
      );

      const skipped = playAll(playing, [
        turn(flame),
        cases.StopStraightening.make({}),
      ]);

      const paid = playAll(playing, straightening);
      const third = playAll(paid, [endTurn, free(flame)]);
      const decided = playAll(third, [turn(star)]);
      const fourth = playAll(decided, [endTurn, free(star)]);

      assert.include(linesAt(session), "Llega a 22 puntos en 4 turnos.");
      assert.include(linesAt(playAll(session, [turn(star)])), "queda girada");
      assert.include(linesAt(second), "Ha llegado Llama");
      assert.include(linesAt(playing), "¿Qué hace Llama?");
      assert.include(linesAt(skipped), "El precio sigue en 1");
      assert.include(linesAt(paid), "El precio sube a 3");
      assert.include(linesAt(third), "vuelve a 1");
      assert.include(linesAt(decided), "¿Giras el Ojo");
      assert.include(linesAt(fourth), "Último turno");
    })
  );

  it.effect("ends on choosing a card after passing the round", () =>
    Effect.gen(function* finish() {
      const session = yield* Tutorial.deal;

      const passed: Session.Session = {
        ...session,
        run: {
          ...session.run,
          round: { ...session.run.round, points: Run.goalOf(session.run) },
        },
      };

      const chosen = playAll(passed, [endTurn, endTurn, endTurn, endTurn]);

      const next = playAll(
        chosen,
        Array.map(Array.take(Run.offerOf(chosen.run.stage), 1), (kind) =>
          cases.AddCard.make({ kind })
        )
      );

      assert.isFalse(Tutorial.isLearned(chosen));
      assert.isTrue(Tutorial.isLearned(next));
      assert.strictEqual(linesAt(next), "");
    })
  );
});
