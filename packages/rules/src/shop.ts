import { Array, Option, pipe, Schema } from "effect";

import * as Card from "./card.ts";

const OFFERED = 3;

export const RENEWAL_STEP = 8;

export const REMOVAL_STEP = 8;

const FIXED_REMOVAL_PRICE = 20;

/** Set when the game is dealt: "Fixed" is how it was before "Rising". */
export type RemovalPricing = "Fixed" | "Rising";

export const ShopSchema = Schema.Struct({
  /** The card paid to leave the deck: one per shop at most. */
  maybeRemoved: Schema.Option(Card.KindSchema),
  /** Every offer shown in this shop. Only the last one can be taken. */
  offers: Schema.NonEmptyArray(Schema.Array(Card.RewardSchema)),
  removalPrice: Schema.Int,
});

export type Shop = typeof ShopSchema.Type;

/** `shuffled`: all the rewards, in the order this round brings them. */
export const firstOffer = (shuffled: readonly Card.Reward[]) =>
  Array.take(shuffled, OFFERED);

/** Unlike renewing, it never gets cheaper again in the next shop. */
export const removalPriceAfter = (removals: number, pricing: RemovalPricing) =>
  pricing === "Rising" ? REMOVAL_STEP * (removals + 1) : FIXED_REMOVAL_PRICE;

export const open = (
  shuffled: readonly Card.Reward[],
  removalPrice: number
): Shop => ({
  maybeRemoved: Option.none(),
  offers: [firstOffer(shuffled)],
  removalPrice,
});

export const offer = ({ offers }: Shop) => Array.lastNonEmpty(offers);

/** Dearer each time, and only within the same shop. */
export const renewalPrice = ({ offers }: Shop) => RENEWAL_STEP * offers.length;

const spentOnRenewals = ({ offers }: Shop) =>
  (RENEWAL_STEP * offers.length * (offers.length - 1)) / 2;

export const spent = (shop: Shop) =>
  spentOnRenewals(shop) +
  (Option.isSome(shop.maybeRemoved) ? shop.removalPrice : 0);

/** The next three of the shuffle, while three are left. */
export const nextOffer = (
  { offers }: Shop,
  shuffled: readonly Card.Reward[]
): Option.Option<readonly Card.Reward[]> =>
  pipe(
    shuffled,
    Array.drop(OFFERED * offers.length),
    Array.take(OFFERED),
    Option.liftPredicate((kinds) => kinds.length === OFFERED)
  );
