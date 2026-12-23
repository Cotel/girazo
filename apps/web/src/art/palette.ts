import type * as Card from "@girazo/rules/card";

export const palette = {
  blue: "#3f9dff",
  coral: "#ff4236",
  cream: "#fff2cd",
  gold: "#ffbb22",
  green: "#37ca86",
  ink: "#1b102c",
  orange: "#ff8b1f",
  pink: "#ff7cbc",
  teal: "#00c6ba",
  violet: "#a171ff",
} as const;

/** The colour of the blot behind each drawing. */
export const colorOf: Record<Card.Kind, string> = {
  Arch: palette.violet,
  Butterfly: palette.pink,
  Cherry: palette.coral,
  Cloud: palette.teal,
  Eye: palette.gold,
  Flower: palette.teal,
  GreenArrows: palette.green,
  Lightning: palette.gold,
  Moon: palette.violet,
  Mountain: palette.green,
  Mouth: palette.coral,
  Rain: palette.blue,
  RedArrows: "#ff493b",
  Spider: palette.violet,
  Spring: palette.orange,
  Wind: palette.green,
  Spiral: palette.pink,
  Star: palette.coral,
  Sun: palette.orange,
  Wave: palette.blue,
};
