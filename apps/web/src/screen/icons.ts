import { Array } from "effect";

const paths = {
  Again: ["M19 12a7 7 0 1 1-2.4-5.3", "M18.5 2.5v5h-5"],
  Cancel: ["M6 6l12 12", "M18 6 6 18"],
  Confirm: ["M4 13l5.5 5.5L20 6"],
  EndRound: ["M6 21V4", "M6 5h13l-3.5 4.5L19 14H6"],
  EndTurn: ["M5 5l9 7-9 7z", "M19 5v14"],
  Progress: ["M3.5 7l9-3 5 13-9 3z", "M15 4.5h5.5v13"],
  Undo: ["M9 4 4 9l5 5", "M4 9h10a5.5 5.5 0 0 1 0 11h-4"],
} as const;

export type Icon = keyof typeof paths;

const SPACE = "http://www.w3.org/2000/svg";

/** Un signo de botón, del color de la letra. Quien lo usa le pone nombre. */
export const draw = (icon: Icon) => {
  const svg = document.createElementNS(SPACE, "svg");

  const lines = Array.map(paths[icon], (line) => {
    const path = document.createElementNS(SPACE, "path");

    path.setAttribute("d", line);

    return path;
  });

  svg.classList.add("sign");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.append(...lines);

  return svg;
};
