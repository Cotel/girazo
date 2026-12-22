import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Record } from "effect";
import { Texture } from "pixi.js";

import * as Marker from "./marker.ts";
import { palette } from "./palette.ts";
import * as Pictograms from "./pictograms.ts";

export const HEIGHT = 560;

export const WIDTH = 400;

const MARGIN = 30;

/** Lo que va escrito en la carta. */
const labels: Record<Card.Kind, string> = {
  Arch: "1 / giro",
  Eye: "+2 / +3",
  Flower: "+1 x N",
  GreenArrows: "1-2 / X",
  RedArrows: "1-2 / pts",
  Star: "+3",
};

const canvasOf = (
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D) => void
) => {
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (context !== null) {
    paint(context);
  }

  return canvas;
};

const textureOf = (canvas: HTMLCanvasElement) =>
  Texture.from({ autoGenerateMipmaps: true, resource: canvas });

const center: Marker.Point = [WIDTH / 2 + MARGIN, HEIGHT / 2 + MARGIN];

const cardOutline = (grow: number) =>
  Marker.rectangle(center, [WIDTH + grow, HEIGHT + grow], 12);

const cardCanvas = (paint: (context: CanvasRenderingContext2D) => void) =>
  canvasOf(WIDTH + MARGIN * 2, HEIGHT + MARGIN * 2, paint);

const body = (seed: number) =>
  textureOf(
    cardCanvas((context) => {
      Marker.fill(context, cardOutline(0), {
        color: palette.cream,
        seed,
        wobble: 4,
      });
      Marker.stroke(context, cardOutline(0), {
        color: palette.ink,
        seed,
        width: 13,
        wobble: 4,
      });
      Marker.stroke(
        context,
        Marker.rectangle(center, [WIDTH - 54, HEIGHT - 54]),
        { color: palette.ink, seed: seed + 20, width: 4, wobble: 3 }
      );
    })
  );

const flat = (color: string, grow: number) =>
  textureOf(
    cardCanvas((context) => {
      Marker.fill(context, cardOutline(grow), { color, seed: 3, wobble: 5 });
    })
  );

const label = (text: string) =>
  textureOf(
    canvasOf(400, 110, (context) => {
      context.fillStyle = palette.ink;
      context.font = '58px "Permanent Marker"';
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(text, 200, 58);
    })
  );

const padlock = (context: CanvasRenderingContext2D, x: number, y: number) => {
  const color = palette.cream;

  Marker.stroke(context, Marker.arc([x, y - 12], [15, 20], [3.1, 6.3]), {
    color,
    seed: 2,
    width: 8,
  });
  Marker.fill(context, Marker.rectangle([x, y + 10], [48, 36]), {
    color,
    seed: 5,
    wobble: 2,
  });
};

const strap = (text: string) =>
  textureOf(
    canvasOf(HEIGHT + 40, 130, (context) => {
      Marker.fill(
        context,
        Marker.rectangle([HEIGHT / 2 + 20, 65], [HEIGHT + 16, 96], 6),
        { color: palette.ink, seed: 8, wobble: 5 }
      );
      padlock(context, 74, 66);
      context.fillStyle = palette.cream;
      context.font = '70px "Permanent Marker"';
      context.textBaseline = "middle";
      context.fillText(text, 116, 70);
    })
  );

const badge = (color: string, draw: "Block" | "Target" | "Turn") =>
  textureOf(
    canvasOf(160, 160, (context) => {
      Marker.fill(context, Marker.arc([80, 80], [66, 66], [0, 6.28]), {
        color,
        seed: 6,
        wobble: 3,
      });
      Marker.stroke(context, Marker.arc([80, 80], [66, 66], [0, 6.4]), {
        color: palette.ink,
        seed: 6,
        width: 10,
      });

      if (draw === "Block") {
        for (const [from, to] of [
          [
            [54, 54],
            [106, 106],
          ],
          [
            [106, 54],
            [54, 106],
          ],
        ] as const) {
          Marker.stroke(context, [from, to], {
            color: palette.ink,
            seed: from[0],
            width: 16,
          });
        }

        return;
      }

      const isTarget = draw === "Target";

      Marker.stroke(
        context,
        isTarget
          ? [
              [80, 116],
              [80, 48],
            ]
          : Marker.arc([80, 86], [32, 32], [3, 6.1]),
        { color: palette.ink, seed: 4, width: 15 }
      );
      Marker.stroke(
        context,
        isTarget
          ? [
              [54, 74],
              [80, 44],
              [106, 74],
            ]
          : [
              [88, 74],
              [113, 92],
              [130, 66],
            ],
        { color: palette.ink, seed: 5, width: 14 }
      );
    })
  );

export const pictogramCanvas = (kind: Card.Kind) =>
  canvasOf(Pictograms.SIZE, Pictograms.SIZE, (context) => {
    Pictograms.paint(context, kind);
  });

/** Todas las texturas, pintadas una vez cuando ya han cargado las letras. */
export const paintAll = () => ({
  badges: {
    Block: badge(palette.violet, "Block"),
    Target: badge(palette.teal, "Target"),
    Turn: badge(palette.gold, "Turn"),
  },
  bodies: [body(1), body(4), body(7)],
  edge: flat(palette.ink, 14),
  glow: flat("#ffffff", 34),
  labels: Record.map(labels, (text) => label(text)),
  pictograms: Record.map(labels, (_text, kind) =>
    textureOf(pictogramCanvas(kind))
  ),
  strap: (throughTurn: number) =>
    strap(
      throughTurn > Round.TURNS ? "hasta el final" : `fin turno ${throughTurn}`
    ),
});

export type CardArt = ReturnType<typeof paintAll>;
