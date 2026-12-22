import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option } from "effect";
import { gsap } from "gsap";
import { Application, Container, Graphics, Text } from "pixi.js";

import * as CardArt from "../art/card-art.ts";
import * as CardText from "../art/card-text.ts";
import { palette } from "../art/palette.ts";
import * as Selection from "../selection.ts";
import type { View } from "../view.ts";
import * as CardView from "./card-view.ts";
import * as Ink from "./ink.ts";
import * as Layout from "./layout.ts";
import * as Limits from "./limits.ts";
import * as Motion from "./motion.ts";

const FONT = "Permanent Marker";

const DROPS = 16;

/** Lo que tarda en verse el pago de los ojos antes de que llegue la carta. */
const EYES_PAUSE = 0.45;

const paymentBy = (round: Round.Round, source: Card.Id) =>
  Option.flatMap(Round.findCard(round, source), ({ kind }) =>
    Option.map(Card.straightener(kind), ({ payment }) => payment)
  );

const roleWhileChoosing = (
  round: Round.Round,
  plan: Activation.Plan,
  { id }: Card.Card
): CardView.Role => {
  if (Array.contains(plan.targets, id)) {
    return "Target";
  }

  // Antes que «se gira»: la Semilla también puede bloquearse a sí misma.
  if (Array.contains(plan.payWith, id)) {
    return Option.contains(paymentBy(round, plan.source), "Turning")
      ? "Turner"
      : "Blocker";
  }

  if (Array.contains(Selection.candidates(round, plan), id)) {
    return "Candidate";
  }

  return id === plan.source ? "Turner" : "Dimmed";
};

const roleOf = (
  { attention, session: { round } }: View,
  card: Card.Card
): CardView.Role =>
  Selection.AttentionSchema.match(attention, {
    Choosing: ({ plan }) => roleWhileChoosing(round, plan, card),
    Consulting: ({ card: consulted }) =>
      consulted === card.id ? "Consulted" : "Idle",
    Idle: () => {
      if (!Round.PhaseSchema.guards.ChoosingFree(round.phase)) {
        return "Idle";
      }

      return Array.contains(Round.targets(round), card.id)
        ? "Candidate"
        : "Dimmed";
    },
  });

/** Primero gira la carta, luego se paga y al final se ve el efecto. */
const PAY_DELAY = 0.28;

const EFFECT_DELAY = 0.62;

/** Cuándo se mueve cada carta de una activación. */
const delaysOf = (happenings: readonly Round.Happening[]) => {
  const isActivation = Array.some(
    happenings,
    Round.Happened.$is("Straightened")
  );

  const maybeSource = Array.findFirst(happenings, Round.Happened.$is("Turned"));

  if (!isActivation || Option.isNone(maybeSource)) {
    return new Map<Card.Id, number>();
  }

  return new Map(
    Array.map(happenings, (happening): [Card.Id, number] => {
      const isEffect = Round.Happened.$is("Straightened")(happening);

      const isSource = happening === maybeSource.value;

      const payment = isSource ? 0 : PAY_DELAY;

      return [happening.card, isEffect ? EFFECT_DELAY : payment];
    })
  );
};

export const make = async ({
  area,
  host,
  scoreAt,
}: {
  area: () => DOMRectReadOnly;
  host: HTMLElement;
  scoreAt: () => DOMRectReadOnly;
}) => {
  Limits.useOneTexturePerPixel();

  const app = new Application();

  await app.init({
    // Las cartas ya vienen con el borde suave; en pantallas densas no se nota.
    antialias: globalThis.devicePixelRatio < 2,
    autoDensity: true,
    background: palette.ink,
    preference: "webgl",
    resizeTo: globalThis.window,
    resolution: Math.min(globalThis.devicePixelRatio, 2),
  });

  app.canvas.setAttribute("aria-hidden", "true");
  host.append(app.canvas);

  const art = await CardArt.paintAll();
  const ink = Ink.make(app.renderer);
  const table = new Container();
  const ghosts = new Container();
  const cards = new Container({ sortableChildren: true });
  const splashes = new Container();
  const floating = new Container();

  table.addChild(ghosts, splashes, cards, floating);
  app.stage.addChild(ink.sprite, table);
  app.ticker.add((ticker) => {
    ink.advance(ticker.deltaMS / 1000);
  });

  let slots = Layout.slots(area());
  let views: readonly CardView.CardView[] = [];
  let shown: Round.Round | null = null;

  const slotAt = (index: number) => slots[index] ?? { size: 1, x: 0, y: 0 };

  const splash = ({ color, isTurn, x, y }: CardView.Landing) => {
    const { size } = slotAt(0);
    const reach = size * (isTurn ? 0.95 : 0.7);

    for (let index = 0; index < (isTurn ? DROPS : DROPS / 2); index += 1) {
      const drop = new Graphics()
        .circle(0, 0, size * (0.018 + (index % 4) * 0.011))
        .fill(index % 3 === 0 ? palette.cream : color);

      const angle = index * 2.4 + x;
      const far = reach * (0.72 + (index % 5) * 0.12);

      drop.position.set(x, y);
      splashes.addChild(drop);
      gsap.to(drop, {
        duration: 0.5,
        ease: "power3.out",
        x: x + Math.cos(angle) * far,
        y: y + Math.sin(angle) * far,
      });
      gsap.to(drop.scale, {
        delay: 0.2,
        duration: 0.35,
        ease: "power2.in",
        onComplete: () => {
          drop.destroy();
        },
        x: 0,
        y: 0,
      });
    }
  };

  const land = (landing: CardView.Landing) => {
    splash(landing);

    if (!landing.isTurn) {
      return;
    }

    ink.pulse(landing.x / app.screen.width, landing.y / app.screen.height);
    gsap.fromTo(
      table,
      { y: 5 },
      { duration: 0.35, ease: "elastic.out(1.2, 0.3)", y: 0 }
    );

    for (const view of views) {
      view.nudge(landing.x, landing.y);
    }
  };

  const float = (index: number, text: string, delay: number) => {
    const { size, x, y } = slotAt(index);
    const isGain = text.startsWith("+");

    const popup = new Text({
      anchor: 0.5,
      style: {
        fill: isGain ? palette.cream : "#ff8a7a",
        fontFamily: FONT,
        fontSize: Math.max(38, size * 0.32),
        padding: 12,
        stroke: { color: palette.ink, join: "round", width: 12 },
      },
      text,
    });

    popup.position.set(x, y - size * 0.1);
    popup.alpha = 0;
    floating.addChild(popup);

    const done = () => {
      popup.destroy();
    };

    if (Motion.isReduced()) {
      gsap
        .timeline({ delay, onComplete: done })
        .to(popup, { alpha: 1, duration: 0.1 })
        .to(popup, { alpha: 0, duration: 0.2 }, "+=0.7");

      return;
    }

    const score = scoreAt();

    gsap
      .timeline({ delay, onComplete: done })
      .set(popup, { alpha: 1 })
      .fromTo(
        popup.scale,
        { x: 0.3, y: 0.3 },
        { duration: 0.28, ease: "back.out(3)", x: 1, y: 1 }
      )
      .to(popup, { duration: 0.28, y: y - size * 0.34 }, "<")
      .to(
        popup,
        {
          duration: 0.34,
          ease: "power2.in",
          x: score.x + score.width / 2,
          y: score.y + score.height / 2,
        },
        "+=0.16"
      )
      .to(
        popup.scale,
        { duration: 0.34, ease: "power2.in", x: 0.4, y: 0.4 },
        "<"
      );
  };

  const drawGhosts = (count: number) => {
    for (const ghost of ghosts.removeChildren()) {
      ghost.destroy({ children: true });
    }

    for (let index = count; index < Layout.SLOTS; index += 1) {
      const { size, x, y } = slotAt(index);
      const width = size * 0.714;

      const ghost = new Container();
      const frame = new Graphics();

      frame.roundRect(-width / 2, -size / 2, width, size, size * 0.03);
      // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- es Graphics de PixiJS, no un array.
      frame.fill({ alpha: 0.28, color: palette.ink });
      frame.stroke({ alpha: 0.5, color: palette.cream, width: 2 });

      const text = new Text({
        alpha: 0.75,
        anchor: 0.5,
        style: {
          fill: palette.cream,
          fontFamily: FONT,
          fontSize: Math.max(14, size * 0.1),
        },
        text: `Turno ${index - 1}`,
      });

      ghost.addChild(frame, text);
      ghost.position.set(x, y);
      ghosts.addChild(ghost);
    }
  };

  const syncCards = (dealt: readonly Card.Card[], arrivalDelay: number) => {
    const kept = Array.takeWhile(
      views,
      (view, index) => view.kind === dealt[index]?.kind
    );

    for (const view of Array.drop(views, kept.length)) {
      view.destroy();
    }

    const added = Array.map(Array.drop(dealt, kept.length), (card, index) => {
      const view = CardView.make({
        art,
        card,
        onLand: land,
        slot: slotAt(card.id),
      });

      cards.addChild(view.root);
      view.arrive(arrivalDelay + index * 0.09);

      return view;
    });

    views = [...kept, ...added];
  };

  const hopTurned = (flower: Card.Id) => {
    for (const [index, view] of views.entries()) {
      if (view.isTurned() && index !== flower) {
        view.hop(0.36 + index * 0.05);
      }
    }
  };

  const play = (happenings: readonly Round.Happening[]) => {
    const isFlip = Array.some(happenings, Round.Happened.$is("Turned"));

    const scored = Array.filter(happenings, Round.Happened.$is("Scored"));

    // Al girar, los puntos saltan cuando la carta toca la mesa.
    for (const [index, { card, points }] of scored.entries()) {
      float(card, `+${points}`, isFlip ? 0.33 : index * 0.12);

      if (isFlip && views[card]?.kind === "Flower") {
        hopTurned(card);
      }
    }

    for (const { card, points } of Array.filter(
      happenings,
      Round.Happened.$is("Spent")
    )) {
      float(card, `-${points}`, PAY_DELAY);
    }

    for (const [index, { card, points }] of Array.filter(
      happenings,
      Round.Happened.$is("Penalized")
    ).entries()) {
      float(card, `-${points}`, EYES_PAUSE + index * 0.12);
    }
  };

  const writeFaces = () => {
    for (const [index, card] of (shown?.table ?? []).entries()) {
      if (shown !== null) {
        views[index]?.write(
          CardText.face(
            card.kind,
            Activation.choices(shown, card),
            slotAt(index).size < CardArt.SMALL_SIZE
          )
        );
      }
    }
  };

  const render = (view: View) => {
    const { round } = view.session;

    const hasEyes = Array.some(view.happenings, Round.Happened.$is("Scored"));

    syncCards(round.table, hasEyes ? EYES_PAUSE : 0);

    const delays = delaysOf(view.happenings);

    for (const [index, card] of round.table.entries()) {
      views[index]?.show(card, {
        delay: delays.get(card.id) ?? 0,
        role: roleOf(view, card),
        turn: round.turn,
      });
    }

    shown = round;
    writeFaces();

    drawGhosts(round.table.length);
    play(view.happenings);

    if (view.refused !== null) {
      views[view.refused]?.refuse();
    }
  };

  const relayout = () => {
    slots = Layout.slots(area());
    ink.resize(app.screen.width, app.screen.height);

    for (const [index, view] of views.entries()) {
      view.move(slotAt(index));
    }

    writeFaces();
    drawGhosts(views.length);
  };

  relayout();

  return {
    relayout,
    render,
    slotAt,
    viewAt: (index: number) => views[index],
  };
};

export type Table = Awaited<ReturnType<typeof make>>;
