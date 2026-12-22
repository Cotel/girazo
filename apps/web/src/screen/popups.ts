import { Array } from "effect";
import { gsap } from "gsap";
import { Container, Graphics, Text } from "pixi.js";

import { palette } from "../art/palette.ts";
import * as Beats from "../beats.ts";
import * as Agenda from "./agenda.ts";
import type * as Layout from "./layout.ts";
import * as Marks from "./marks.ts";
import * as Motion from "./motion.ts";

const FONT = "Permanent Marker";

/** Lo que tarda el destello de una carta contada en llegar. */
const COUNT_FLIGHT = 0.16;

const PAY_FLIGHT = 0.27;

const LINGER = 0.8;

/** Lo que tarda el x2 en ir de Cereza al marcador. */
export const ARMING = 0.64;

const LOSS = "#ff8a7a";

export interface Payment {
  readonly color: string;
  readonly points: number;
}

interface Popup {
  owed: number;
  readonly root: Container;
  readonly timeline: gsap.core.Timeline;
}

interface Scored {
  readonly beat: Beats.Scoring;
  readonly color: string;
  /** Dónde están las cartas o huecos que se cuentan, en orden. */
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

/** El porqué, en una tira de tinta. */
const strip = (reason: string, size: number) => {
  const root = new Container();

  const text = new Text({
    anchor: 0.5,
    style: {
      fill: palette.cream,
      fontFamily: "Rubik",
      fontSize: size,
      fontWeight: "600",
    },
    text: reason,
  });

  const width = text.width + size;
  const height = size * 1.6;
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
  // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- es Graphics de PixiJS, no un array.
  tape.fill({ color: palette.ink });
  root.addChild(tape, text);

  return root;
};

/** Las cifras que saltan de las cartas y pagan al marcador. */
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
    popups = Array.filter(popups, (other) => other !== popup);
  };

  const open = ({ x, y }: Marks.Spot, owed: number): Popup => {
    const root = new Container();

    const popup: Popup = {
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

  const fade = ({ root, timeline }: Popup, at: number) => {
    timeline.to(
      root,
      {
        alpha: 0,
        duration: 0.2,
        y: Motion.isReduced() ? root.y : root.y - 14,
      },
      at
    );
  };

  const score = ({ beat, color, from, slot }: Scored) => {
    const { at, isDoubled, points, tally } = beat;
    const { size, x, y } = slot;
    const isMoving = !Motion.isReduced();
    const center = { x, y: y - size * 0.16 };
    const popup = open(center, points);
    const { root, timeline } = popup;
    const settled = Beats.settlesAt(beat);
    const letters = Math.max(38, size * 0.3);
    const beforeDouble = isDoubled ? points / 2 : points;
    const counts = isMoving && Array.isReadonlyArrayNonEmpty(from);
    const first = counts ? tally.unit : beforeDouble;
    const number = lettering(`+${first}`, letters, palette.cream);
    const paint = Marks.draw("swash", letters * 1.12, color);
    const swash = Marks.draw("swash", letters * 0.92, palette.ink);

    root.addChild(paint, swash, number);

    if (tally.reason !== "") {
      const why = strip(tally.reason, Math.max(13, size * 0.07));

      why.position.set(0, letters * 0.92);
      root.addChild(why);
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
            number.text = `+${(index + 1) * tally.unit}`;
          },
          [],
          lands
        );
      }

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

    if (isDoubled) {
      const stamp = lettering("×2", letters * 0.72, palette.gold);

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

    const leaves = settled + 0.12;

    if (isMoving) {
      timeline.call(
        () => {
          marks.spark({
            color,
            from: { x: root.x, y: root.y },
            lasts: PAY_FLIGHT / timeline.timeScale(),
            size: Math.max(14, letters * 0.34),
            to: scoreAt(),
          });
        },
        [],
        leaves
      );
    }

    timeline.call(
      () => {
        pay(popup, { color: palette.gold, points });
      },
      [],
      isMoving ? leaves + PAY_FLIGHT : settled
    );
    fade(popup, settled + LINGER);
  };

  const lose = (
    { at, points }: { at: number; points: number },
    { size, x, y }: Layout.Slot
  ) => {
    const popup = open({ x, y: y - size * 0.1 }, -points);

    const letters = Math.max(34, size * 0.26);

    popup.root.addChild(
      Marks.draw("swash", letters * 0.85, palette.ink),
      lettering(`-${points}`, letters, LOSS)
    );
    appear(popup, at);
    popup.timeline.call(
      () => {
        pay(popup, { color: LOSS, points: -points });
      },
      [],
      at
    );

    if (!Motion.isReduced()) {
      popup.timeline.to(
        popup.root,
        { duration: 0.5, ease: "power1.in", y: y + size * 0.12 },
        at + 0.2
      );
    }

    popup.timeline.to(popup.root, { alpha: 0, duration: 0.2 }, at + 0.55);
  };

  /** El x2 de Cereza va de la carta al marcador, donde se queda esperando. */
  const armDouble = ({ size, x, y }: Layout.Slot, at: number) => {
    if (Motion.isReduced()) {
      return;
    }

    const popup = open({ x, y: y + size * 0.16 }, 0);
    const { root, timeline } = popup;

    root.addChild(lettering("×2", Math.max(34, size * 0.26), palette.gold));
    appear(popup, at);
    // En la misma línea: si va con prisa, el vuelo también.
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
    /** Puntos ya sumados en las reglas que el marcador aún no enseña. */
    owed: () => Array.reduce(popups, 0, (sum, { owed }) => sum + owed),
    score,
  };
};

export type Popups = ReturnType<typeof make>;
