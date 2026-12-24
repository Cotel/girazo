import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import * as Run from "@girazo/rules/run";
import { Array, Option, pipe, Predicate } from "effect";
import { gsap } from "gsap";
import { Application, Container, Graphics, Text } from "pixi.js";

import * as CardArt from "../art/card-art.ts";
import * as CardText from "../art/card-text.ts";
import { colorOf, palette } from "../art/palette.ts";
import * as Beats from "../beats.ts";
import * as Catalogs from "../language/catalogs.ts";
import * as Selection from "../selection.ts";
import type * as Tally from "../tally.ts";
import type { View } from "../view.ts";
import * as Agenda from "./agenda.ts";
import * as CardView from "./card-view.ts";
import * as Ink from "./ink.ts";
import * as Layout from "./layout.ts";
import * as Limits from "./limits.ts";
import * as Marks from "./marks.ts";
import * as Motion from "./motion.ts";
import * as Pile from "./pile.ts";
import * as Popups from "./popups.ts";
import type { Scoreboard } from "./scoreboard.ts";

const FONT = "Permanent Marker";

/** A seal comes down before it sticks: the hit is when it does. */
const SEAL_DROP = 0.12;

/** With this many cards used in a turn, everything already hits its hardest. */
const FULL_FORCE = 7;

const paymentBy = (round: Round.Round, source: Card.Id) =>
  Option.flatMap(Round.findCard(round, source), ({ kind }) =>
    Option.map(Card.straightener(kind), ({ payment }) => payment)
  );

const payerRole: Record<Card.Payment, CardView.Role> = {
  Freezing: "Freezer",
  Points: "Turner",
  Removing: "Removed",
};

const aimRole: Record<Card.Aim, CardView.Role> = {
  Chilling: "Freezer",
  Cloning: "Model",
  Locking: "Locker",
  Turning: "Turner",
  Straightening: "Target",
  Sweeping: "Removed",
};

const targetRole = (round: Round.Round, source: Card.Id): CardView.Role =>
  pipe(
    Round.findCard(round, source),
    Option.flatMap(({ kind }) => Round.aimOf(round, kind)),
    Option.match({ onNone: () => "Target", onSome: (aim) => aimRole[aim] })
  );

const roleWhileChoosing = (
  round: Round.Round,
  plan: Activation.Plan,
  { id }: Card.Card
): CardView.Role => {
  const isPaying = Array.contains(plan.payWith, id);
  const isCandidate = Array.contains(Selection.candidates(round, plan), id);

  if (Array.contains(plan.targets, id)) {
    if (isPaying) {
      return "FrozenTarget";
    }

    const canStillPay = isCandidate && !Activation.isComplete(round, plan);
    const isPaidWithCards = Activation.cardsToPay(round, plan) > 0;

    return canStillPay && isPaidWithCards
      ? "PayingTarget"
      : targetRole(round, plan.source);
  }

  // Before "will tilt": Sprout can also freeze itself.
  if (isPaying) {
    return Option.match(paymentBy(round, plan.source), {
      onNone: () => "Turner",
      onSome: (payment) => payerRole[payment],
    });
  }

  if (isCandidate) {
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

const { $is } = Beats.Beating;

const isTilt = $is("Turns");

const isTurning = Predicate.or(
  Predicate.or(isTilt, $is("Straightens")),
  $is("Rebounds")
);

const momentOf =
  (isIt: (beat: Beats.Beat) => boolean) =>
  (beats: readonly Beats.Beat[], id: Card.Id) =>
    pipe(
      Array.findFirst(beats, (beat) => isIt(beat) && beat.card === id),
      Option.match({ onNone: () => 0, onSome: ({ at }) => at })
    );

const turningAt = momentOf(isTurning);

const holdingAt = momentOf(Predicate.or($is("Freezes"), $is("Locks")));

const isLeaving = $is("Leaves");

/** A clone that ends with the turn leaves once it has scored. */
const leavingAt = (beats: readonly Beats.Beat[], id: Card.Id) => {
  const own = Array.filter(beats, ({ card }) => card === id);

  return pipe(
    Array.findFirst(own, isLeaving),
    Option.map(({ at }) => at),
    Option.orElse(() => Option.map(Array.last(own), ({ at }) => at + 0.35)),
    Option.getOrElse(() => 0)
  );
};

const eaterOf = (beats: readonly Beats.Beat[], id: Card.Id) =>
  pipe(
    Array.filter(beats, isLeaving),
    Array.findFirst(({ card }) => card === id),
    Option.map(({ eater }) => eater),
    // Mouth can remove itself: nobody else eats it.
    Option.filter((eater) => eater !== id)
  );

interface Place {
  readonly color: string;
  readonly slot: Layout.Slot;
}

const placesIn = (views: ReadonlyMap<Card.Id, CardView.CardView>) =>
  new Map(
    Array.map([...views], ([id, one]): [Card.Id, Place] => [
      id,
      { color: colorOf[one.kind], slot: one.place() },
    ])
  );

/** What there is to tell when going from one table to the next. */
export interface Told {
  readonly beats: readonly Beats.Beat[];
  readonly goesBack: boolean;
  /** Something was played this round, even if there is nothing to tell. */
  readonly goesOn: boolean;
  readonly isNewRound: boolean;
  /** How long a card being tilted takes to land. */
  readonly land: number;
}

/** A card already in place stays the same one until the round changes. */
const isSameCard = (view: CardView.CardView, card: Card.Card) =>
  view.kind === card.kind && view.isEphemeral === card.isEphemeral;

export const make = async ({
  area,
  host,
  scoreboard,
}: {
  area: () => DOMRectReadOnly;
  host: HTMLElement;
  scoreboard: Scoreboard;
}) => {
  Limits.useOneTexturePerPixel();

  const app = new Application();

  await app.init({
    // The cards already have smooth edges; on dense screens it makes no
    // difference.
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
  const below = new Container();
  const floating = new Container();
  const above = new Container();
  const agenda = Agenda.make();
  const marks = Marks.make({ above, below });
  const pile = Pile.make(art);

  table.addChild(ghosts, pile.root, below, cards, floating, above);
  app.stage.addChild(ink.sprite, table);
  app.ticker.add((ticker) => {
    ink.advance(ticker.deltaMS / 1000);
  });

  const nowhere: Layout.Slot = { size: 1, x: 0, y: 0 };

  let slots = Layout.slots(area(), 0);
  let views: ReadonlyMap<Card.Id, CardView.CardView> = new Map();
  let shown: Round.Round | null = null;

  const slotAt = (index: number) => slots[index] ?? nowhere;

  const pileSpot = () => Layout.pile(area(), slots, app.screen.width);

  const slotOf = (id: Card.Id) => views.get(id)?.place() ?? nowhere;

  const popups = Popups.make({
    doubleAt: scoreboard.doubleSpot,
    layer: floating,
    marks,
    onPaid: (payment) => {
      if (scoreboard.pay(payment, popups.owed())) {
        marks.burst(scoreboard.pointsSpot(), {
          amount: 18,
          colors: [palette.gold, palette.cream, palette.orange],
          reach: 150,
          size: 17,
        });
      }
    },
    scoreAt: scoreboard.pointsSpot,
  });

  const pulse = ({ x, y }: Marks.Spot) => {
    ink.pulse(x / app.screen.width, y / app.screen.height);
  };

  const shake = (reach: number) => {
    if (!Motion.isReduced()) {
      gsap.fromTo(
        table,
        { y: reach },
        { duration: 0.4, ease: "elastic.out(1.2, 0.3)", y: 0 }
      );
    }
  };

  /** How hard things hit: it grows with the cards used in the turn. */
  let force: Marks.Force = 0;

  const land = ({ color, how, x, y }: CardView.Landing) => {
    const hit = { color, force, size: slotAt(0).size, x, y };

    const landings: Record<CardView.Landing["how"], () => void> = {
      Arrives: () => {
        marks.dust(hit);
      },
      Straightens: () => {
        marks.lift(hit);
      },
      Turns: () => {
        marks.impact(hit);
        pulse(hit);
        shake(5 + force * 5);

        for (const view of views.values()) {
          view.nudge(x, y);
        }
      },
    };

    landings[how]();
  };

  /** The slots of the cards still to come, if they fit and any are left. */
  const drawGhosts = () => {
    for (const ghost of ghosts.removeChildren()) {
      ghost.destroy({ children: true });
    }

    if (shown === null) {
      return;
    }

    const { drawPile, table: dealt, turn } = shown;

    pile.show(pileSpot(), drawPile.length);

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
      // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- it is a PixiJS Graphics, not an array.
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
        text: Catalogs.words.turnNumber(turn + index + 1),
      });

      ghost.addChild(frame, text);
      ghost.position.set(x, y);
      ghosts.addChild(ghost);
    }
  };

  const syncCards = (
    dealt: readonly Card.Card[],
    { beats, isNewRound }: Told
  ) => {
    const next = new Map<Card.Id, CardView.CardView>();

    for (const [index, card] of dealt.entries()) {
      const slot = slotAt(index);
      const old = views.get(card.id);

      if (old !== undefined && isSameCard(old, card)) {
        old.move(slot, true);
        next.set(card.id, old);
      } else {
        const view = CardView.make({ art, card, onLand: land, slot });

        cards.addChild(view.root);
        next.set(card.id, view);

        if (isNewRound) {
          view.arrive(index * Beats.DEAL_APART, {
            from: pileSpot(),
            isEphemeral: false,
          });
        }
      }
    }

    for (const [id, view] of views) {
      if (next.get(id) !== view) {
        // On undo or a new round nobody leaves: it is another table.
        if (Array.isReadonlyArrayNonEmpty(beats)) {
          view.leave(
            leavingAt(beats, id),
            Option.map(eaterOf(beats, id), slotOf)
          );

          // Mouth is seen tilting even when it removes itself.
          if (Array.some(beats, (beat) => isTilt(beat) && beat.card === id)) {
            view.tilt(turningAt(beats, id));
          }
        } else {
          view.destroy();
        }
      }
    }

    views = next;
  };

  const spotOf = ({ card }: Tally.Origin) => slotOf(card);

  /** The counted cards hop one by one, each with its figure. */
  const hopCounted = ({ at, card, tally }: Beats.Scoring) => {
    for (const [index, origin] of tally.origins.entries()) {
      if (origin.card !== card) {
        views.get(origin.card)?.hop(at + index * Beats.COUNT_APART);
      }
    }
  };

  /** What is seen of each thing that happens, besides the card moving. */
  const tell = (
    beat: Beats.Beat,
    placeOf: (id: Card.Id) => Place
  ): readonly Agenda.Entry[] =>
    Beats.Beating.$match(beat, {
      Arrives: ({ at, card }) => {
        views.get(card)?.arrive(at, { from: pileSpot(), isEphemeral: false });

        return [];
      },
      Clones: ({ at, card, model }) => {
        views.get(card)?.arrive(at, { from: slotOf(model), isEphemeral: true });

        return [];
      },
      Freezes: ({ at, card }) => [
        {
          act: () => {
            views.get(card)?.chill();
            marks.frost({ ...slotOf(card), force });
          },
          at: at + SEAL_DROP,
        },
      ],
      Leaves: ({ at, card, eater }) => {
        const { color } = placeOf(card);

        return [
          {
            act: () => {
              marks.dust({ ...placeOf(eater).slot, color, force });
            },
            at: at + 0.3,
          },
        ];
      },
      Locks: ({ at, card }) => [
        {
          act: () => {
            const slot = slotOf(card);

            marks.clamp({ ...slot, force });
            pulse(slot);
            shake(9);
          },
          at: at + SEAL_DROP,
        },
      ],
      Loses: (lost) => {
        popups.lose(lost, placeOf(lost.card).slot);

        return [];
      },
      Reacts: (reacted) => {
        const { color, slot } = placeOf(reacted.card);

        popups.score({
          beat: Beats.Beating.Scores({ ...reacted, multiplier: 1 }),
          color,
          from: [],
          slot,
        });
        views.get(reacted.card)?.hop(reacted.at);

        return [
          {
            act: () => {
              marks.cheer({ ...slot, color, force });
            },
            at: reacted.at,
          },
        ];
      },
      Rebounds: () => [],
      Scores: (scored) => {
        popups.score({
          beat: scored,
          color: placeOf(scored.card).color,
          from: Array.map(scored.tally.origins, spotOf),
          slot: placeOf(scored.card).slot,
        });
        hopCounted(scored);

        return [];
      },
      Straightens: () => [],
      Turns: () => [],
    });

  const hopAll = () => {
    for (const [index, view] of [...views.values()].entries()) {
      view.hop(index * 0.05);
    }
  };

  const cheer = (part: number) => {
    const at = {
      x: app.screen.width * part,
      y: app.screen.height * (0.3 + ((part * 7) % 3) * 0.1),
    };

    pulse(at);
    marks.burst(at, {
      amount: 22,
      colors: [palette.gold, palette.cream, palette.pink, palette.teal],
      reach: Math.min(app.screen.width, app.screen.height) * 0.4,
      size: 24,
    });
  };

  const winning = Array.map([0.5, 0.2, 0.8, 0.35, 0.65], (part, index) => ({
    act: () => {
      cheer(part);
    },
    at: index * 0.24,
  }));

  const passing: readonly Agenda.Entry[] = [
    { act: hopAll, at: 0 },
    {
      act: () => {
        cheer(0.5);
      },
      at: 0,
    },
  ];

  const verdict = Run.StageSchema.match({
    Choosing: () => passing,
    Lost: () => [
      {
        act: () => {
          for (const view of views.values()) {
            view.sag();
          }
        },
        at: 0,
      },
    ],
    Playing: () => [],
    Shopping: () => passing,
    Won: () => [{ act: hopAll, at: 0 }, ...winning],
  });

  const writeFaces = () => {
    if (shown === null) {
      return;
    }

    for (const card of shown.table) {
      const isSmall = slotOf(card.id).size < CardArt.SMALL_SIZE;

      views
        .get(card.id)
        ?.write(
          CardText.face(card.kind, Activation.terms(shown, card), isSmall),
          Card.isHeld(card, shown.turn)
        );
    }
  };

  const render = (view: View, told: Told) => {
    const { refused, session } = view;
    const { round, stage } = session.run;
    const { beats, goesBack, goesOn, isNewRound, land: landsAt } = told;
    const { moves } = session.game;

    if (isNewRound || goesBack) {
      agenda.cut();
      popups.clear();
    }

    if (isNewRound) {
      for (const old of views.values()) {
        old.destroy();
      }

      views = new Map();
    }

    // A clone of Eye scores and leaves: its figure comes from where it was.
    const placesBefore = placesIn(views);

    slots = Layout.slots(area(), round.table.length);
    syncCards(round.table, told);

    const places = new Map([...placesBefore, ...placesIn(views)]);

    const placeOf = (id: Card.Id) =>
      places.get(id) ?? { color: palette.cream, slot: nowhere };

    if (goesOn) {
      force = Math.min(1, (Beats.streak(moves) - 1) / FULL_FORCE);
      agenda.hurry();
      popups.hurry();
      agenda.add([
        ...Array.flatMap(beats, (beat) => tell(beat, placeOf)),
        ...Array.map(verdict(stage), ({ act, at }) => ({
          act,
          at: at + Beats.understoodAt(beats),
        })),
      ]);

      Option.map(Beats.arming(round, beats), (card) => {
        popups.armDouble(placeOf(card).slot, Beats.armsAt(beats, landsAt));
      });

      if (Beats.endsTurn(moves)) {
        pulse({ x: app.screen.width / 2, y: app.screen.height });
      }
    }

    for (const card of round.table) {
      views.get(card.id)?.show(card, {
        holdsAt: holdingAt(beats, card.id),
        role: roleOf(view, card),
        turn: round.turn,
        turnsAt: turningAt(beats, card.id),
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
    owed: popups.owed,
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
