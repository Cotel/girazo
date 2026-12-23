import { Array, Option } from "effect";
import { gsap } from "gsap";
import { Container, Graphics, Text } from "pixi.js";

import { palette } from "../art/palette.ts";
import * as Beats from "../beats.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Tally from "../tally.ts";
import * as Words from "../words.ts";
import * as Agenda from "./agenda.ts";
import * as Flier from "./flier.ts";
import type * as Layout from "./layout.ts";
import * as Marks from "./marks.ts";
import * as Motion from "./motion.ts";

const FONT = "Permanent Marker";

/** How long the sparkle of a counted card takes to arrive. */
const COUNT_FLIGHT = 0.16;

/** How long the x2 takes from Cherry to the scoreboard. */
export const ARMING = 0.64;

const LOSS = "#ff8a7a";

export interface Payment {
  readonly color: string;
  readonly points: number;
}

interface Popup {
  maybeFlier: Option.Option<Flier.Flier>;
  owed: number;
  readonly root: Container;
  readonly timeline: gsap.core.Timeline;
}

interface Scored {
  readonly beat: Beats.Scoring;
  readonly color: string;
  /** Where the counted cards or empty slots are, in order. */
  readonly from: readonly Marks.Spot[];
  readonly slot: Layout.Slot;
}

const lettering = (text: string, size: number, fill: string) =>
  new Text({
    anchor: 0.5,
    style: {
      fill,
      fontFamily: FONT,
      fontSize: size,
      padding: 12,
      stroke: { color: palette.ink, join: "round", width: size * 0.24 },
    },
    text,
  });

const written = (points: number) => (points < 0 ? `-${-points}` : `+${points}`);

/** The reason, on a strip of ink that stays within its card. */
const strip = (reason: string, size: number, widest: number) => {
  const root = new Container();

  const text = new Text({
    anchor: 0.5,
    style: {
      align: "center",
      fill: palette.cream,
      fontFamily: FONT,
      fontSize: size,
      lineHeight: size * 1.15,
      wordWrap: true,
      wordWrapWidth: widest,
    },
    text: reason,
  });

  const width = text.width + size;
  const height = text.height + size * 0.45;
  const tape = new Graphics();

  tape.poly([
    -width / 2 - 2,
    -height / 2 + 1,
    width / 2,
    -height / 2 - 2,
    width / 2 + 3,
    height / 2 - 1,
    -width / 2 + 1,
    height / 2 + 2,
  ]);
  // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- it is a PixiJS Graphics, not an array.
  tape.fill({ color: palette.ink });
  root.addChild(tape, text);

  return root;
};

const whyBelow = (reason: string, letters: number, size: number) => {
  const why = strip(reason, Math.max(13, size * 0.07), size * 0.85);

  // It grows downwards: with two lines it does not cover the figure.
  why.position.set(0, letters * 0.62 + why.height / 2);

  return why;
};

/** The figures that jump off the cards and pay the scoreboard. */
export const make = ({
  doubleAt,
  layer,
  marks,
  onPaid,
  scoreAt,
}: {
  doubleAt: () => Marks.Spot;
  layer: Container;
  marks: Marks.Marks;
  onPaid: (payment: Payment) => void;
  scoreAt: () => Marks.Spot;
}) => {
  let popups: readonly Popup[] = [];

  const close = (popup: Popup) => {
    popup.timeline.kill();
    popup.root.destroy({ children: true });
    Option.map(popup.maybeFlier, (flier) => {
      flier.remove();
    });
    popups = Array.filter(popups, (other) => other !== popup);
  };

  const open = ({ x, y }: Marks.Spot, owed: number): Popup => {
    const root = new Container();

    const popup: Popup = {
      maybeFlier: Option.none(),
      owed,
      root,
      timeline: gsap.timeline({
        onComplete: () => {
          close(popup);
        },
      }),
    };

    root.position.set(x, y);
    root.visible = false;
    layer.addChild(root);
    popups = [...popups, popup];

    return popup;
  };

  const pay = (popup: Popup, payment: Payment) => {
    popup.owed = 0;
    onPaid(payment);
  };

  const appear = ({ root, timeline }: Popup, at: number) => {
    timeline.set(root, { visible: true }, at);

    if (!Motion.isReduced()) {
      timeline.fromTo(
        root.scale,
        { x: 0.3, y: 0.3 },
        { duration: 0.2, ease: "back.out(3)", x: 1, y: 1 },
        at
      );
    }
  };

  /**
   * The figure leaves its blot and its reason on the card and goes off to pay.
   */
  const send = (
    popup: Popup,
    beat: Beats.Counted,
    {
      number,
      payment,
      size,
    }: {
      readonly number: Text;
      readonly payment: Payment;
      readonly size: number;
    }
  ) => {
    const { root, timeline } = popup;
    const hasMotion = !Motion.isReduced();
    const leaves = Beats.leavesAt(beat);

    if (hasMotion) {
      popup.maybeFlier = Option.some(
        Flier.launch(timeline, {
          at: leaves,
          color: payment.points < 0 ? LOSS : palette.cream,
          from: { x: root.x, y: root.y },
          lasts: Beats.FLIGHT,
          size,
          text: written(payment.points),
          to: scoreAt,
        })
      );
      timeline.set(number, { visible: false }, leaves);
    }

    timeline
      .to(root, { alpha: 0, duration: 0.2 }, hasMotion ? leaves : leaves + 0.4)
      .call(
        () => {
          pay(popup, payment);
        },
        [],
        Beats.paidAt(beat, hasMotion)
      );
  };

  const score = ({ beat, color, from, slot }: Scored) => {
    const { at, multiplier, points, tally } = beat;
    const { size, x, y } = slot;
    const isMoving = !Motion.isReduced();
    const center = { x, y: y - size * 0.16 };
    const popup = open(center, points);
    const { root, timeline } = popup;
    const settled = Beats.settlesAt(beat);
    const letters = Math.max(38, size * 0.3);
    const isMultiplied = multiplier > 1;
    const alone = points / multiplier;
    const counts = Array.isReadonlyArrayNonEmpty(from);
    const first = counts ? Tally.subtotal(tally, 1) : alone;
    const number = lettering(`+${first}`, letters, palette.cream);
    const paint = Marks.draw("swash", letters * 1.12, color);
    const swash = Marks.draw("swash", letters * 0.92, palette.ink);

    root.addChild(paint, swash, number);

    if (Option.isSome(tally.maybeReason)) {
      const reason = Words.tally(Catalogs.words, tally.maybeReason.value);

      root.addChild(whyBelow(reason, letters, size));
    }

    appear(popup, at);

    if (counts) {
      for (const [index, origin] of from.entries()) {
        const lands = at + index * Beats.COUNT_APART;

        timeline.call(
          marks.spark,
          [
            {
              color,
              from: origin,
              lasts: COUNT_FLIGHT,
              size: Math.max(9, size * 0.06),
              to: center,
            },
          ],
          Math.max(0, lands - COUNT_FLIGHT)
        );
        timeline.call(
          () => {
            number.text = `+${Tally.subtotal(tally, index + 1)}`;
          },
          [],
          lands
        );
      }

      if (isMoving) {
        timeline.fromTo(
          number.scale,
          { x: 1.35, y: 1.35 },
          {
            duration: 0.22,
            ease: "power2.out",
            immediateRender: false,
            x: 1,
            y: 1,
          },
          at + (from.length - 1) * Beats.COUNT_APART
        );
      }
    }

    if (isMultiplied) {
      const stamp = lettering(`×${multiplier}`, letters * 0.72, palette.gold);

      stamp.position.set(letters * 1.05, -letters * 0.5);
      stamp.rotation = 0.16;
      stamp.visible = false;
      root.addChild(stamp);
      timeline.call(
        () => {
          stamp.visible = true;
          number.text = `+${points}`;
        },
        [],
        settled
      );

      if (isMoving) {
        timeline
          .fromTo(
            stamp.scale,
            { x: 2.6, y: 2.6 },
            {
              duration: 0.16,
              ease: "power3.in",
              immediateRender: false,
              x: 1,
              y: 1,
            },
            settled
          )
          .fromTo(
            number.scale,
            { x: 1.6, y: 1.6 },
            {
              duration: 0.4,
              ease: "elastic.out(1, 0.4)",
              immediateRender: false,
              x: 1,
              y: 1,
            },
            settled + 0.1
          );
      }
    }

    send(popup, beat, {
      number,
      payment: { color: palette.gold, points },
      size: letters,
    });
  };

  const lose = (beat: Beats.Losing, { size, x, y }: Layout.Slot) => {
    const { at, points } = beat;
    const popup = open({ x, y: y - size * 0.1 }, -points);
    const letters = Math.max(34, size * 0.26);
    const number = lettering(written(-points), letters, LOSS);

    popup.root.addChild(
      Marks.draw("swash", letters * 0.85, palette.ink),
      number
    );

    appear(popup, at);
    send(popup, beat, {
      number,
      payment: { color: LOSS, points: -points },
      size: letters,
    });
  };

  /** Cherry's x2 goes from the card to the scoreboard, where it waits. */
  const armDouble = ({ size, x, y }: Layout.Slot, at: number) => {
    if (Motion.isReduced()) {
      return;
    }

    const popup = open({ x, y: y + size * 0.16 }, 0);
    const { root, timeline } = popup;

    root.addChild(lettering("×2", Math.max(34, size * 0.26), palette.gold));
    appear(popup, at);
    // On the same timeline: if it is hurried, so is the flight.
    timeline
      .to(
        root,
        {
          duration: 0.3,
          ease: "power2.in",
          x: () => doubleAt().x,
          y: () => doubleAt().y,
        },
        at + 0.34
      )
      .to(
        root.scale,
        { duration: 0.3, ease: "power2.in", x: 0.5, y: 0.5 },
        at + 0.34
      );
    timeline.set(root, { visible: false }, at + ARMING);
  };

  return {
    armDouble,
    clear: () => {
      for (const popup of popups) {
        close(popup);
      }
    },
    hurry: () => {
      for (const { timeline } of popups) {
        timeline.timeScale(Agenda.HURRY);
      }
    },
    lose,
    /**
     * Points already added by the rules that the scoreboard does not show yet.
     */
    owed: () => Array.reduce(popups, 0, (sum, { owed }) => sum + owed),
    score,
  };
};

export type Popups = ReturnType<typeof make>;
