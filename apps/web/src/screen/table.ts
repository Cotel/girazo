import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option, pipe } from "effect";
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

const payerRole: Record<Card.Payment, CardView.Role> = {
  Freezing: "Freezer",
  Drawing: "Turner",
  Points: "Turner",
  Removing: "Removed",
  Turning: "Turner",
};

const aimRole: Record<Card.Aim, CardView.Role> = {
  Cloning: "Model",
  FreezingForRound: "Freezer",
};

const targetRole = (round: Round.Round, source: Card.Id): CardView.Role =>
  pipe(
    Round.findCard(round, source),
    Option.flatMap(({ kind }) => Card.aim(kind)),
    Option.match({ onNone: () => "Target", onSome: (aim) => aimRole[aim] })
  );

const roleWhileChoosing = (
  round: Round.Round,
  plan: Activation.Plan,
  { id }: Card.Card
): CardView.Role => {
  if (Array.contains(plan.targets, id)) {
    return targetRole(round, plan.source);
  }

  // Antes que «se gira»: la Semilla también puede congelarse a sí misma.
  if (Array.contains(plan.payWith, id)) {
    return Option.match(paymentBy(round, plan.source), {
      onNone: () => "Turner",
      onSome: (payment) => payerRole[payment],
    });
  }

  if (Array.contains(Selection.candidates(round, plan), id)) {
    return "Candidate";
  }

  return id === plan.source ? "Turner" : "Dimmed";
};

const roleOf = (
  { attention, session }: View,
  card: Card.Card
): CardView.Role => {
  const { round } = session.run;

  return Selection.AttentionSchema.match(attention, {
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
};

/** Primero gira la carta, luego se paga y al final se ve el efecto. */
const PAY_DELAY = 0.28;

const EFFECT_DELAY = 0.62;

/** Cuándo se mueve cada carta de una activación. */
const delaysOf = (happenings: readonly Round.Happening[]) => {
  const maybeSource = Array.findFirst(happenings, Round.Happened.$is("Turned"));

  if (Option.isNone(maybeSource)) {
    return new Map<Card.Id, number>();
  }

  const source = maybeSource.value.card;

  const isEffect = Round.Happened.$match({
    Arrived: () => false,
    Frozen: () => false,
    Cloned: () => true,
    Penalized: () => false,
    Removed: () => false,
    Scored: () => false,
    Spent: () => false,
    Straightened: () => true,
    Turned: () => false,
  });

  const paidOrDone = Array.map(happenings, (happening): [Card.Id, number] => [
    happening.card,
    isEffect(happening) ? EFFECT_DELAY : PAY_DELAY,
  ]);

  return new Map([...paidOrDone, [source, 0]]);
};

/** Un suceso con puntos, listo para saltar de su carta. */
interface Popup {
  readonly card: Card.Id;
  readonly delay: number;
  readonly text: string;
}

/** Una carta ya puesta sigue siendo la suya mientras no cambie de ronda. */
const isSameCard = (view: CardView.CardView, card: Card.Card) =>
  view.kind === card.kind && view.isClone === card.isClone;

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

  const nowhere: Layout.Slot = { size: 1, x: 0, y: 0 };

  let slots = Layout.slots(area(), 0);
  let views: ReadonlyMap<Card.Id, CardView.CardView> = new Map();
  let shown: Round.Round | null = null;
  let shownRound = "";

  const slotAt = (index: number) => slots[index] ?? nowhere;

  const slotOf = (id: Card.Id) => views.get(id)?.place() ?? nowhere;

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

    for (const view of views.values()) {
      view.nudge(landing.x, landing.y);
    }
  };

  const float = ({ card, delay, text }: Popup) => {
    const { size, x, y } = slotOf(card);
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

  /** Los sitios de las cartas que aún llegarán, si caben y quedan. */
  const drawGhosts = () => {
    for (const ghost of ghosts.removeChildren()) {
      ghost.destroy({ children: true });
    }

    if (shown === null) {
      return;
    }

    const { drawPile, table: dealt, turn } = shown;

    const coming = Math.min(
      Round.TURNS - turn,
      drawPile.length,
      slots.length - dealt.length
    );

    for (let index = 0; index < coming; index += 1) {
      const { size, x, y } = slotAt(dealt.length + index);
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
        text: `Turno ${turn + index + 1}`,
      });

      ghost.addChild(frame, text);
      ghost.position.set(x, y);
      ghosts.addChild(ghost);
    }
  };

  const syncCards = (
    dealt: readonly Card.Card[],
    {
      delays,
      hasHappened,
      pause,
    }: {
      delays: ReadonlyMap<Card.Id, number>;
      hasHappened: boolean;
      pause: number;
    }
  ) => {
    const next = new Map<Card.Id, CardView.CardView>();

    let added = 0;

    for (const [index, card] of dealt.entries()) {
      const slot = slotAt(index);
      const old = views.get(card.id);

      if (old !== undefined && isSameCard(old, card)) {
        old.move(slot, true);
        next.set(card.id, old);
      } else {
        const view = CardView.make({ art, card, onLand: land, slot });

        cards.addChild(view.root);
        view.arrive((delays.get(card.id) ?? pause) + added * 0.09);
        next.set(card.id, view);
        added += 1;
      }
    }

    for (const [id, view] of views) {
      if (next.get(id) !== view) {
        // Al deshacer o empezar ronda no se va nadie: es otra mesa.
        if (hasHappened) {
          view.leave(delays.get(id) ?? pause);
        } else {
          view.destroy();
        }
      }
    }

    views = next;
  };

  /** Saltan las cartas por las que otra ha sumado. */
  const hopCounted = (source: Card.Id) => {
    const kind = views.get(source)?.kind;

    if (kind !== "Flower" && kind !== "Mountain") {
      return;
    }

    const counted = Array.filter(
      [...views],
      ([id, view]) => id !== source && view.isTurned() === (kind === "Flower")
    );

    for (const [index, [, view]] of counted.entries()) {
      view.hop(0.36 + index * 0.05);
    }
  };

  /** Al girar, los puntos saltan cuando la carta toca la mesa. */
  const scoreDelay = (
    happenings: readonly Round.Happening[],
    card: Card.Id,
    index: number
  ) => {
    const isFlip = Array.some(happenings, Round.Happened.$is("Turned"));
    const hasPaid = Array.some(happenings, Round.Happened.$is("Spent"));
    const kind = views.get(card)?.kind;

    if (isFlip) {
      return kind !== undefined && Card.hasTargets(kind)
        ? EFFECT_DELAY + 0.2
        : 0.33;
    }

    return hasPaid ? EFFECT_DELAY : index * 0.12;
  };

  const popupsOf = (happenings: readonly Round.Happening[]) => {
    const scored = Array.filter(happenings, Round.Happened.$is("Scored"));
    const spent = Array.filter(happenings, Round.Happened.$is("Spent"));
    const penalized = Array.filter(happenings, Round.Happened.$is("Penalized"));

    return [
      ...Array.map(scored, ({ card, points }, index): Popup => ({
        card,
        delay: scoreDelay(happenings, card, index),
        text: `+${points}`,
      })),
      ...Array.map(spent, ({ card, points }, index): Popup => ({
        card,
        delay: PAY_DELAY + index * 0.12,
        text: `-${points}`,
      })),
      ...Array.map(penalized, ({ card, points }, index): Popup => ({
        card,
        delay: EYES_PAUSE + index * 0.12,
        text: `-${points}`,
      })),
    ];
  };

  const writeFaces = () => {
    if (shown === null) {
      return;
    }

    for (const card of shown.table) {
      const isSmall = slotOf(card.id).size < CardArt.SMALL_SIZE;

      views
        .get(card.id)
        ?.write(
          CardText.face(card.kind, Activation.terms(shown, card), isSmall)
        );
    }
  };

  const render = (view: View) => {
    const { happenings, refused, session } = view;
    const { number, round } = session.run;

    const roundKey = `${session.game.seed}/${number}`;

    if (roundKey !== shownRound) {
      for (const old of views.values()) {
        old.destroy();
      }

      views = new Map();
      shownRound = roundKey;
    }

    const isTurnEnd = !Array.some(happenings, Round.Happened.$is("Turned"));
    const hasEyes = Array.some(happenings, Round.Happened.$is("Scored"));
    const delays = delaysOf(happenings);

    // Un clon de Ojo suma y se va: sus puntos salen antes de quitarlo.
    for (const popup of popupsOf(happenings)) {
      if (views.has(popup.card)) {
        float(popup);
      }
    }

    for (const { card } of Array.filter(
      happenings,
      Round.Happened.$is("Scored")
    )) {
      if (!isTurnEnd) {
        hopCounted(card);
      }
    }

    slots = Layout.slots(area(), round.table.length);
    syncCards(round.table, {
      delays,
      hasHappened: Array.isReadonlyArrayNonEmpty(happenings),
      pause: isTurnEnd && hasEyes ? EYES_PAUSE : 0,
    });

    for (const card of round.table) {
      views.get(card.id)?.show(card, {
        delay: delays.get(card.id) ?? 0,
        role: roleOf(view, card),
        turn: round.turn,
      });
    }

    shown = round;
    writeFaces();
    drawGhosts();

    if (refused !== null) {
      views.get(refused)?.refuse();
    }
  };

  const relayout = () => {
    const dealt = shown?.table ?? [];

    slots = Layout.slots(area(), dealt.length);
    ink.resize(app.screen.width, app.screen.height);

    for (const [index, { id }] of dealt.entries()) {
      views.get(id)?.move(slotAt(index), false);
    }

    writeFaces();
    drawGhosts();
  };

  relayout();

  return {
    relayout,
    render,
    setVisible: (isVisible: boolean) => {
      table.visible = isVisible;
    },
    slotOf,
    viewOf: (id: Card.Id) => views.get(id),
  };
};

export type Table = Awaited<ReturnType<typeof make>>;
