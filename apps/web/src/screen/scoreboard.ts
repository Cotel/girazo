import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option, pipe } from "effect";
import { gsap } from "gsap";

import { palette } from "../art/palette.ts";
import * as Beats from "../beats.ts";
import * as Catalogs from "../language/catalogs.ts";
import type * as View from "../view.ts";
import * as Words from "../words.ts";
import * as Agenda from "./agenda.ts";
import { byId } from "./element.ts";
import type * as Marks from "./marks.ts";
import * as Motion from "./motion.ts";
import * as Popups from "./popups.ts";

const { words } = Catalogs;

/** The more it costs to straighten, the hotter it burns. */
const heats = [palette.cream, palette.gold, palette.orange, "#ff7a6b"] as const;

const HOTTEST = "#ff7a6b";

const middleOf = (node: HTMLElement): Marks.Spot => {
  const { height, width, x, y } = node.getBoundingClientRect();

  return { x: x + width / 2, y: y + height / 2 };
};

const punch = (node: HTMLElement, scale: number) => {
  if (!Motion.isReduced()) {
    gsap.fromTo(
      node,
      { scale },
      {
        clearProps: "scale",
        duration: 0.45,
        ease: "elastic.out(1, 0.4)",
        overwrite: "auto",
        scale: 1,
      }
    );
  }
};

/** The game's numbers, which change when what changes them arrives. */
export const make = () => {
  const points = byId("points");
  const goal = byId("goal");
  const turn = byId("turn");
  const price = byId("price");
  const double = byId("double");
  const standing = byId("standing");
  const agenda = Agenda.make();

  let total = 0;
  let goalPoints = 0;
  let shown = 0;
  let maybeSession: Option.Option<View.View["session"]> = Option.none();

  const reached = () => shown >= goalPoints;

  /**
   * What other cards score is seen last, though it may have paid for the move:
   * until it lands, what is left never shows below zero.
   */
  const write = (value: number) => {
    shown = Math.max(0, value);
    points.textContent = `${shown}`;
    points.classList.toggle("reached", reached());
  };

  const writePrice = (value: number) => {
    price.textContent = value === 0 ? words.scoreboard.free : `${value}`;
    price.style.color = heats[Math.max(0, value - 1)] ?? HOTTEST;
  };

  const showMultiplier = (multiplier: number) => {
    const isWaiting = multiplier > 1;
    const text = `×${multiplier}`;

    if (
      double.hidden === isWaiting ||
      (isWaiting && double.textContent !== text)
    ) {
      double.hidden = !isWaiting;
      // Once spent it leaves as it was.
      double.textContent = isWaiting ? text : double.textContent;
      punch(double, 1.8);
    }
  };

  const raise = (value: number) => () => {
    writePrice(value);
    punch(price, 1.3 + Math.min(value, 6) * 0.08);
  };

  return {
    /** Even while hidden, the x2 keeps its place. */
    doubleSpot: () => middleOf(double),
    /** Says whether this payment reached the goal. */
    pay: ({ color, points: paid }: Popups.Payment, owed: number) => {
      const wasReached = reached();

      write(total - owed);
      punch(points, 1.25 + Math.min(Math.abs(paid), 14) * 0.045);

      if (!Motion.isReduced()) {
        gsap.fromTo(
          points,
          { color },
          { clearProps: "color", duration: 0.45, ease: "power2.in" }
        );
      }

      return !wasReached && reached();
    },
    /** The only place that says where points fly to. */
    pointsSpot: () => middleOf(points),
    /** `owed` is the points still flying from the cards to the scoreboard. */
    render: (
      { session }: View.View,
      {
        beats,
        land,
        owed,
      }: { beats: readonly Beats.Beat[]; land: number; owed: number }
    ) => {
      if (Option.contains(maybeSession, session)) {
        return;
      }

      const isFirst = Option.isNone(maybeSession);
      const { run } = session;
      const { round } = run;
      const isFree = Round.PhaseSchema.guards.ChoosingFree(round.phase);
      const turnText = `${round.turn}/${Round.TURNS}`;

      agenda.cut();
      maybeSession = Option.some(session);
      total = round.points;
      goalPoints = Run.goalOf(run);
      goal.textContent = words.scoreboard.of(goalPoints);
      write(total - owed);
      standing.textContent = Words.scoreboard(words, run);

      if (turn.textContent !== turnText) {
        turn.textContent = turnText;

        if (!isFirst) {
          punch(turn, 1.5);
        }
      }

      const rises = Array.filter(
        beats,
        (beat) => Beats.Beating.$is("Straightens")(beat) && beat.price > 0
      );

      const settledPrice = isFree ? 0 : round.price;

      writePrice(settledPrice - (isFree ? 0 : rises.length));

      const doubled = pipe(
        Array.filter(beats, Beats.Beating.$is("Scores")),
        // The x2 stays for every card it doubles.
        Array.findLast(({ multiplier }) => multiplier > 1)
      );

      agenda.add([
        ...(isFree
          ? []
          : Array.map(rises, ({ at }, index) => ({
              act: raise(settledPrice - rises.length + index + 1),
              at,
            }))),
        {
          act: () => {
            showMultiplier(round.multiplier);
          },
          at: Option.match(doubled, {
            onNone: () =>
              Option.isSome(Beats.arming(round, beats))
                ? Beats.armsAt(beats, land) +
                  (Motion.isReduced() ? 0 : Popups.ARMING)
                : 0,
            onSome: Beats.settlesAt,
          }),
        },
      ]);
    },
  };
};

export type Scoreboard = ReturnType<typeof make>;
