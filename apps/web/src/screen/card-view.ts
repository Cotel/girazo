import * as Card from "@girazo/rules/card";
import { Option } from "effect";
import { gsap } from "gsap";
import { Container, Sprite } from "pixi.js";

import * as CardArt from "../art/card-art.ts";
import type * as CardText from "../art/card-text.ts";
import { colorOf } from "../art/palette.ts";
import type * as Layout from "./layout.ts";
import * as Motion from "./motion.ts";

/** The card's part in the choice under way. */
export type Role =
  | "Freezer"
  | "Candidate"
  | "Consulted"
  | "Dimmed"
  /** Straightened and frozen at once. */
  | "FrozenTarget"
  | "Idle"
  | "Locker"
  | "Model"
  /** Straightened, and it can still be frozen too. */
  | "PayingTarget"
  | "Removed"
  | "Target"
  | "Turner";

interface Showing {
  readonly holdsAt: number;
  readonly role: Role;
  readonly turn: number;
  readonly turnsAt: number;
}

export interface Landing {
  readonly color: string;
  readonly how: "Arrives" | "Straightens" | "Turns";
  readonly x: number;
  readonly y: number;
}

const QUARTER = Math.PI / 2;

const DIMMED_TINT = 0x8d_84_a6;

/** The paper of a clone, so it is not mistaken for the card it copies. */
const CLONE_TINT = "#ffc4e2";

const roleGlow: Record<Role, { alpha: number; tint: string }> = {
  Freezer: { alpha: 1, tint: "#9558f7" },
  Candidate: { alpha: 0.95, tint: "#12d6c0" },
  Consulted: { alpha: 1, tint: "#fff2cd" },
  Dimmed: { alpha: 0, tint: "#ffffff" },
  FrozenTarget: { alpha: 1, tint: "#12d6c0" },
  Idle: { alpha: 0, tint: "#ffffff" },
  Locker: { alpha: 1, tint: "#ff8b1f" },
  Model: { alpha: 1, tint: "#ff7cbc" },
  PayingTarget: { alpha: 0.95, tint: "#12d6c0" },
  Removed: { alpha: 1, tint: "#ff4236" },
  Target: { alpha: 1, tint: "#12d6c0" },
  Turner: { alpha: 1, tint: "#f6ad14" },
};

const breathing: ReadonlySet<Role> = new Set(["Candidate", "PayingTarget"]);

/** How icy a card stays while frozen, upright or tilted. */
const FROZEN_CHILL = 0.42;

/** Two darkenings at once would swallow the lettering. */
const LOCKED_WHILE_DIMMED = 0.35;

/** How far the mark of a chosen card moves aside to leave a seal in view. */
const BESIDE_SEAL = 152;

/** Seals gather in the corner opposite the turn sign and never cover the text. */
const SEALS = { size: 1, step: 166 };

/** A clone can carry three, so they are smaller to fit its width. */
const CLONE_SEALS = { size: 0.88, step: 150 };

const mix = (from: number, to: number, part: number) =>
  from + (to - from) * part;

/** A seal drops from above and sticks at once. */
const stick = (seal: Sprite, part: number, size: number) => {
  seal.alpha = Math.min(1, part * 1.6);
  seal.scale.set(size * (1.8 - part * 0.8));
};

const centered = (texture: ConstructorParameters<typeof Sprite>[0]) => {
  const sprite = new Sprite(texture);

  sprite.anchor.set(0.5);

  return sprite;
};

/** A card on the table: `pose` is the only thing animated. */
export const make = ({
  art,
  card,
  onLand,
  slot: firstSlot,
}: {
  art: CardArt.CardArt;
  card: Card.Card;
  onLand: (landing: Landing) => void;
  slot: Layout.Slot;
}) => {
  const root = new Container();
  const frame = new Container();
  const edge = centered(art.edge);
  const glow = centered(art.glow);
  const body = centered(art.bodies[card.id % art.bodies.length]);
  const face = art.makeFace(card.kind);
  const drawing = centered(face.texture);
  const hourglass = centered(art.seals.Ephemeral);
  const ice = centered(art.seals.Ice);
  const lock = centered(art.seals.Lock);
  // Between the paper and the drawing: a lock never touches the lettering.
  const veil = centered(art.lockVeil);
  // The white of the silhouette, tinted with ice: only seen while freezing.
  const chillness = centered(art.glow);
  const badge = centered(art.badges.Target);

  // Only for a card that is both straightened and frozen.
  const secondBadge = centered(art.badges.Freeze);

  chillness.alpha = 0;
  chillness.tint = "#d4f4ff";
  frame.addChild(body, veil, drawing, chillness);
  root.addChild(edge, glow, frame, hourglass, ice, lock, secondBadge, badge);

  if (card.isEphemeral) {
    body.tint = CLONE_TINT;
  }

  const seals = card.isEphemeral ? CLONE_SEALS : SEALS;

  hourglass.visible = card.isEphemeral;
  hourglass.scale.set(seals.size);

  const tilt = CardArt.tiltOf(card.id);

  const pose = {
    angle: card.upright ? 0 : 1,
    badge: 0,
    frozen: 0,
    glow: 0,
    hover: 0,
    lift: 0,
    locked: 0,
    nudgeX: 0,
    nudgeY: 0,
    press: 0,
    secondBadge: 0,
    shrink: 0,
    spin: 0,
    squash: 0,
  };

  // `slot` is where it is going; `spot`, where it is while the table
  // rearranges.
  let slot = firstSlot;
  const spot = { ...firstSlot };

  let shown = card;
  let role: Role = "Idle";
  let isLying = !card.upright;

  let maybeWritten: Option.Option<{
    readonly face: CardText.Face;
    readonly isHeld: boolean;
  }> = Option.none();

  let hasIce = false;
  let hasLock = false;
  let badgeShift = 0;
  let flip: gsap.core.Timeline | null = null;
  let entrance: gsap.core.Timeline | null = null;

  const apply = () => {
    const height = pose.lift + pose.hover * 0.16;

    const scale =
      (spot.size / CardArt.HEIGHT) *
      (1 + height * 0.13 - pose.press * 0.06) *
      (1 - pose.shrink);

    const rotation = pose.angle * QUARTER + tilt + pose.spin;

    root.position.set(
      spot.x + pose.nudgeX * spot.size,
      spot.y + (pose.nudgeY - height * 0.12) * spot.size
    );
    root.scale.set(scale * (1 + pose.squash), scale * (1 - pose.squash));

    frame.rotation = rotation;
    glow.rotation = rotation;
    glow.alpha = pose.glow;
    edge.rotation = rotation;
    edge.position.set(-13 - height * 34, 17 + height * 78);
    edge.alpha = 1 - height * 0.45;

    veil.alpha = pose.locked * (role === "Dimmed" ? LOCKED_WHILE_DIMMED : 1);

    for (const seal of [hourglass, ice, lock]) {
      seal.position.set(mix(150, 226, pose.angle), mix(-222, -146, pose.angle));
      seal.rotation = tilt;
    }

    // The hourglass holds the corner and the other seal hangs below it. With
    // all three the lock moves beside it: there the ice would cover the turn
    // sign.
    if (card.isEphemeral) {
      lock.x -= seals.step * pose.frozen;
      lock.y += seals.step * (1 - pose.frozen);
    }

    ice.y += seals.step * (card.isEphemeral ? 1 : pose.locked);

    stick(ice, pose.frozen, seals.size);
    stick(lock, pose.locked, seals.size);
    badge.position.set(
      mix(168, 244, pose.angle) - badgeShift,
      mix(-236, -160, pose.angle)
    );
    badge.scale.set(pose.badge * 0.95);
    secondBadge.position.set(badge.x - 132, badge.y);
    secondBadge.scale.set(pose.secondBadge * 0.95);
  };

  const animate = ({
    delay = 0,
    duration,
    ease = "none",
    ...values
  }: Partial<typeof pose> & {
    delay?: number;
    duration: number;
    ease?: string;
  }) => {
    const isReduced = Motion.isReduced();

    gsap.to(pose, {
      ...values,
      delay,
      duration: isReduced ? 0.1 : duration,
      ease: isReduced ? "none" : ease,
      onUpdate: apply,
    });
  };

  const land = (how: Landing["how"]) => {
    onLand({
      color: colorOf[shown.kind],
      how,
      x: slot.x,
      y: slot.y,
    });
  };

  const paint = () => {
    Option.map(maybeWritten, ({ face: written, isHeld }) => {
      face.paint(written, { isHeld, isTilted: isLying });
    });
  };

  /** Lantern goes out as it lands, not when it is asked to tilt. */
  const settle = (isTilted: boolean) => {
    isLying = isTilted;
    paint();
  };

  /** Where it rests among the other cards once it has landed. */
  let depth = 0;

  const turnTo = (angle: number, delay: number) => {
    const isTurn = angle === 1;

    flip?.kill();
    root.zIndex = 10;

    if (Motion.isReduced()) {
      Object.assign(pose, { lift: 0, press: 0, squash: 0 });
      flip = gsap
        .timeline({ delay, onUpdate: apply })
        .to(pose, { angle, duration: 0.12, ease: "none" })
        .call(settle, [isTurn])
        .set(root, { zIndex: depth });

      return;
    }

    // It shrinks and pulls back, jumps while tilting and lands hard. The
    // landing is what you feel, so everything else is timed from it.
    flip = gsap
      .timeline({ delay, onUpdate: apply })
      .to(pose, {
        angle: isTurn ? -0.07 : 1.07,
        duration: 0.06,
        ease: "power2.out",
        press: 1,
      })
      .to(pose, {
        angle,
        duration: isTurn ? 0.36 : 0.42,
        ease: isTurn ? "back.out(2.1)" : "back.out(1.5)",
      })
      .to(
        pose,
        {
          duration: 0.14,
          ease: "power2.out",
          lift: isTurn ? 1 : 0.75,
          press: 0,
        },
        "<"
      )
      .to(
        pose,
        { duration: isTurn ? 0.13 : 0.18, ease: "power3.in", lift: 0 },
        "<0.14"
      )
      .call(land, [isTurn ? "Turns" : "Straightens"])
      .call(settle, [isTurn])
      .set(root, { zIndex: depth })
      .fromTo(
        pose,
        { squash: isTurn ? 0.11 : 0.055 },
        { duration: 0.55, ease: "elastic.out(1.1, 0.35)", squash: 0 }
      );
  };

  const breathe = () => {
    gsap.killTweensOf(pose, "glow");

    if (breathing.has(role) && !Motion.isReduced()) {
      gsap.fromTo(
        pose,
        { glow: 0.95 },
        {
          duration: 0.75,
          ease: "sine.inOut",
          glow: 0.35,
          onUpdate: apply,
          repeat: -1,
          yoyo: true,
        }
      );

      return;
    }

    animate({ duration: 0.15, glow: roleGlow[role].alpha });
  };

  const showRole = (next: Role) => {
    if (next === role) {
      return;
    }

    role = next;
    glow.tint = roleGlow[role].tint;
    root.tint = role === "Dimmed" ? DIMMED_TINT : 0xff_ff_ff;
    breathe();

    const badges = {
      Freezer: art.badges.Freeze,
      Candidate: null,
      Consulted: null,
      Dimmed: null,
      FrozenTarget: art.badges.Target,
      Idle: null,
      Locker: art.badges.Lock,
      Model: art.badges.Clone,
      PayingTarget: art.badges.Target,
      Removed: art.badges.Remove,
      Target: art.badges.Target,
      Turner: art.badges.Turn,
    };

    const picked = badges[role];

    if (picked !== null) {
      badge.texture = picked;
      badgeShift = card.isEphemeral || hasIce || hasLock ? BESIDE_SEAL : 0;
    }

    animate({
      badge: picked === null ? 0 : 1,
      secondBadge: role === "FrozenTarget" ? 1 : 0,
      duration: 0.28,
      ease: "back.out(2.4)",
    });
  };

  let restingChill = 0;

  const seal = (status: "frozen" | "locked", isOn: boolean, delay: number) => {
    gsap.killTweensOf(pose, status);
    animate({
      [status]: isOn ? 1 : 0,
      delay,
      duration: isOn ? 0.2 : 0.3,
      ease: isOn ? "power3.in" : "power2.out",
    });
  };

  const showHolds = (
    next: Card.Card,
    { delay, turn }: { delay: number; turn: number }
  ) => {
    const isFrozen = Card.isFrozen(next, turn);

    if (isFrozen !== hasIce) {
      hasIce = isFrozen;
      restingChill = isFrozen ? FROZEN_CHILL : 0;
      gsap.to(chillness, {
        alpha: restingChill,
        delay,
        duration: 0.2,
        // Undoing mid-sweep would otherwise leave a thawed card icy.
        overwrite: "auto",
      });
      seal("frozen", isFrozen, delay);
    }

    if (next.isLocked !== hasLock) {
      hasLock = next.isLocked;
      seal("locked", hasLock, delay);
    }
  };

  const destroy = () => {
    flip?.kill();
    entrance?.kill();

    // One at a time: given a list, GSAP leaves alive the one not yet started.
    for (const target of [pose, spot, root, chillness]) {
      gsap.killTweensOf(target);
    }

    root.destroy({ children: true });
    face.destroy();
  };

  apply();

  return {
    /** It arrives from the deck, or peels off the card it copies. */
    arrive: (
      delay: number,
      { from, isEphemeral }: { from: Layout.Slot; isEphemeral: boolean }
    ) => {
      root.visible = false;

      if (Motion.isReduced()) {
        entrance = gsap
          .timeline({ delay })
          .set(root, { visible: true })
          .fromTo(root, { alpha: 0 }, { alpha: 1, duration: 0.1 });

        return;
      }

      const start = {
        lift: isEphemeral ? 0.5 : 1.2,
        nudgeX: (from.x - slot.x) / slot.size,
        nudgeY: (from.y - slot.y) / slot.size,
        shrink: 1 - from.size / slot.size,
        spin: isEphemeral ? 0.12 : 1.1,
      };

      root.zIndex = 20;
      entrance = gsap
        .timeline({ delay, onUpdate: apply })
        .set(root, { visible: true })
        .fromTo(pose, start, {
          duration: 0.46,
          ease: "power2.out",
          nudgeX: 0,
          nudgeY: 0,
          shrink: 0,
          spin: 0,
        })
        .to(pose, { duration: 0.16, ease: "power3.in", lift: 0 }, "-=0.14")
        .call(land, ["Arrives"])
        .set(root, { zIndex: 0 })
        .fromTo(
          pose,
          { squash: 0.06 },
          { duration: 0.5, ease: "elastic.out(1, 0.35)", squash: 0 }
        );
      Object.assign(pose, start);
      apply();
    },
    /** The cold sweeps the whole card as it freezes. */
    chill: () => {
      if (!Motion.isReduced()) {
        gsap.killTweensOf(chillness);
        gsap.fromTo(
          chillness,
          { alpha: 0.85 },
          { alpha: restingChill, duration: 0.55, ease: "power2.in" }
        );
      }
    },
    destroy,
    hop: (delay: number) => {
      if (!Motion.isReduced()) {
        gsap.fromTo(
          pose,
          { hover: 0 },
          {
            delay,
            duration: 0.13,
            ease: "power2.out",
            hover: 2.4,
            onUpdate: apply,
            repeat: 1,
            yoyo: true,
          }
        );
      }
    },
    hover: (isOver: boolean) => {
      animate({ duration: 0.16, ease: "power2.out", hover: isOver ? 1 : 0 });
    },
    isEphemeral: card.isEphemeral,
    isTurned: () => !shown.upright,
    kind: card.kind,
    /**
     * It leaves the table: into the Mouth that eats it, or into thin air if a
     * clone.
     */
    leave: (delay: number, maybeEater: Option.Option<Layout.Slot>) => {
      gsap.killTweensOf(pose);
      animate({ badge: 0, delay, duration: 0.2, glow: 0, secondBadge: 0 });

      const way = Option.match(maybeEater, {
        onNone: () => ({ nudgeY: -0.5, shrink: 0.2, spin: 0.5 }),
        onSome: (eater) => ({
          nudgeX: (eater.x - slot.x) / slot.size,
          nudgeY: (eater.y - slot.y) / slot.size,
          shrink: 0.88,
          spin: 1.4,
        }),
      });

      root.zIndex = Option.isSome(maybeEater) ? 30 : 0;
      gsap.to(root, { alpha: 0, delay: delay + 0.2, duration: 0.16 });

      if (!Motion.isReduced()) {
        animate({ ...way, delay, duration: 0.36, ease: "power2.in" });
      }

      gsap.delayedCall(delay + 0.45, destroy);
    },
    /**
     * It jumps when the screen changes and slides when the table rearranges.
     */
    move: (next: Layout.Slot, isSliding: boolean) => {
      const isSame =
        next.x === slot.x && next.y === slot.y && next.size === slot.size;

      if (isSame) {
        return;
      }

      slot = next;
      gsap.killTweensOf(spot);

      if (!isSliding || Motion.isReduced()) {
        Object.assign(spot, next);
        apply();

        return;
      }

      gsap.to(spot, {
        ...next,
        duration: 0.34,
        ease: "power2.inOut",
        onUpdate: apply,
      });
    },
    /** The shake from a neighbouring card landing nearby. */
    nudge: (fromX: number, fromY: number) => {
      const away = { x: slot.x - fromX, y: slot.y - fromY };
      const distance = Math.hypot(away.x, away.y);

      if (distance < 1 || Motion.isReduced()) {
        return;
      }

      const force = Math.min(0.045, (0.05 * slot.size) / distance);

      gsap.fromTo(
        pose,
        {
          nudgeX: (away.x / distance) * force,
          nudgeY: (away.y / distance) * force,
        },
        {
          duration: 0.6,
          ease: "elastic.out(1, 0.3)",
          nudgeX: 0,
          nudgeY: 0,
          onUpdate: apply,
        }
      );
    },
    place: () => slot,
    press: (isDown: boolean) => {
      animate({ duration: 0.07, ease: "power2.out", press: isDown ? 1 : 0 });
    },
    refuse: () => {
      if (!Motion.isReduced()) {
        gsap.fromTo(
          pose,
          { spin: 0.07 },
          {
            duration: 0.45,
            ease: "elastic.out(1.2, 0.18)",
            onUpdate: apply,
            spin: 0,
          }
        );
      }
    },
    root,
    /** On losing, the card goes dark and droops. */
    sag: () => {
      root.tint = DIMMED_TINT;

      if (!Motion.isReduced()) {
        animate({
          duration: 0.7,
          ease: "bounce.out",
          nudgeY: 0.05,
          spin: tilt * 1.6,
        });
      }
    },
    show: (
      next: Card.Card,
      { holdsAt, role: nextRole, turn, turnsAt }: Showing
    ) => {
      const isFlipping = next.upright !== shown.upright;

      showHolds(next, { delay: holdsAt, turn });
      showRole(nextRole);

      if (isFlipping) {
        turnTo(next.upright ? 0 : 1, turnsAt);
      }

      shown = next;
    },
    /** For a card that leaves in the same move that tilts it. */
    tilt: (delay: number) => {
      // Another card is already sliding into its place.
      depth = 30;
      turnTo(1, delay);
      root.zIndex = depth;
    },
    write: (next: CardText.Face, isHeld: boolean) => {
      maybeWritten = Option.some({ face: next, isHeld });
      paint();
    },
  };
};

export type CardView = ReturnType<typeof make>;
