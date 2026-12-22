const query = "(prefers-reduced-motion: reduce)";

export const isReduced = () => globalThis.matchMedia(query).matches;

export const onChange = (listener: () => void) => {
  globalThis.matchMedia(query).addEventListener("change", listener);
};
