import type * as Card from "@girazo/rules/card";

export const palette = {
  coral: "#ff4236",
  cream: "#fff2cd",
  gold: "#ffbb22",
  ink: "#1b102c",
  teal: "#00c6ba",
  violet: "#a171ff",
} as const;

/** El color de la mancha de cada dibujo. */
export const colorOf: Record<Card.Kind, string> = {
  Arch: palette.violet,
  Eye: palette.gold,
  Flower: palette.teal,
  GreenArrows: "#37ca86",
  RedArrows: "#ff493b",
  Star: palette.coral,
};
