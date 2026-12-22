import type * as Settings from "../settings.ts";

const query = "(prefers-reduced-motion: reduce)";

let chosen: Settings.Motion = "System";

/** Lo que pide el dispositivo, se haya elegido lo que se haya elegido. */
export const isReducedBySystem = () => globalThis.matchMedia(query).matches;

/** El único sitio al que preguntar si hay que moverse poco. */
export const isReduced = () =>
  chosen === "System" ? isReducedBySystem() : chosen === "Reduced";

export const choose = (motion: Settings.Motion) => {
  chosen = motion;
};
