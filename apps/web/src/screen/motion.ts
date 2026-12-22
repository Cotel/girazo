import type * as Settings from "../settings.ts";

const query = "(prefers-reduced-motion: reduce)";

let chosen: Settings.Motion = "System";

/** What the device asks for, whatever has been chosen here. */
export const isReducedBySystem = () => globalThis.matchMedia(query).matches;

/** The only place to ask whether motion should be reduced. */
export const isReduced = () =>
  chosen === "System" ? isReducedBySystem() : chosen === "Reduced";

export const choose = (motion: Settings.Motion) => {
  chosen = motion;
};
