import type * as Card from "@girazo/rules/card";
import { Array, Option, pipe, Record } from "effect";
import { Texture } from "pixi.js";

import type * as CardText from "./card-text.ts";
import * as Drawings from "./drawings.ts";
import type { Glyph } from "./drawings.ts";
import * as Marker from "./marker.ts";
import { palette } from "./palette.ts";
import * as Piece from "./piece.ts";

export const HEIGHT = 560;

export const WIDTH = 400;

const MARGIN = 30;

/** Below this length, in pixels, a card uses the large lettering. */
export const SMALL_SIZE = 210;

const FONT = '"Permanent Marker", sans-serif';

type Picture = HTMLImageElement;

const pictureFrom = async (source: string): Promise<Picture> => {
  const image = new Image();

  image.src = source;
  await image.decode();

  return image;
};

const loadPictures = async <Name extends string>(
  sources: Record<Name, string>
) => {
  const loaded = await Promise.all(
    Array.map(
      Record.toEntries(sources),
      async ([name, source]) => [name, await pictureFrom(source)] as const
    )
  );

  return new Map<string, Picture>(loaded);
};

const blankCanvas = (width: number, height: number) => {
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  return canvas;
};

const canvasOf = (
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D) => void
) => {
  const canvas = blankCanvas(width, height);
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

const drawPicture = (
  context: CanvasRenderingContext2D,
  picture: Picture | undefined,
  { size, x, y }: { size: number; x: number; y: number }
) => {
  if (picture !== undefined) {
    context.drawImage(picture, x - size / 2, y - size / 2, size, size);
  }
};

const paper = (seed: number, border: number) =>
  cardCanvas((context) => {
    Marker.fill(context, cardOutline(0), {
      color: palette.cream,
      seed,
      wobble: 4,
    });
    Marker.stroke(context, cardOutline(0), {
      color: palette.ink,
      seed,
      width: border,
      wobble: 4,
    });
  });

const silhouette = (color: string, grow: number) =>
  cardCanvas((context) => {
    Marker.fill(context, cardOutline(grow), { color, seed: 3, wobble: 5 });
  });

const BORDER = 8;

/**
 * What a lock puts between the paper and the drawing: the card falls into the
 * dark from its edges, and the middle stays lit so it can still be read.
 */
const lockVeil = () =>
  cardCanvas((context) => {
    const [x, y] = center;
    const light = context.createRadialGradient(x, y, 70, x, y, 350);

    Marker.fill(context, cardOutline(0), {
      color: palette.ink,
      seed: 3,
      wobble: 4,
    });

    light.addColorStop(0, "rgb(0 0 0 / 93%)");
    light.addColorStop(0.45, "rgb(0 0 0 / 73%)");
    light.addColorStop(1, "rgb(0 0 0 / 0%)");
    context.globalCompositeOperation = "destination-out";
    context.fillStyle = light;
    context.fillRect(0, 0, WIDTH + MARGIN * 2, HEIGHT + MARGIN * 2);
  });

const PAPER_SEEDS = [1, 4, 7];

const TILTS = [-0.05, 0.045, -0.03, 0.055, -0.045, 0.03, -0.035];

/** How crooked a card lies, in radians: always the same for the same card. */
export const tiltOf = (index: number) => TILTS[index % TILTS.length] ?? 0;

type Glyphs = ReadonlyMap<string, Picture>;

const GAP = 0.18;

/** A struck row fades a little so the line does not swallow the figure. */
const STRUCK_FADE = 0.62;

/** Ice and lock mute the row as well: fading it less keeps it readable. */
const HELD_STRUCK_FADE = 0.85;

const setFont = (context: CanvasRenderingContext2D, size: number) => {
  context.font = `${size}px ${FONT}`;
};

/** Writes lettering and signs in a row, centred, within the card. */
const writeLine = (
  context: CanvasRenderingContext2D,
  glyphs: Glyphs,
  {
    line,
    size,
    struckFade,
    y,
  }: { line: CardText.Line; size: number; struckFade: number; y: number }
) => {
  const widthAt = (fontSize: number) => (piece: Piece.Piece) => {
    setFont(context, fontSize);

    return Piece.Pieced.$match(piece, {
      Sign: () => fontSize * 1.22,
      Text: ({ text }) => context.measureText(text).width,
    });
  };

  const spanAt = (fontSize: number) =>
    Array.reduce(
      line.pieces,
      (line.pieces.length - 1) * fontSize * GAP,
      (sum, piece) => sum + widthAt(fontSize)(piece)
    );

  const fitted = size * Math.min(1, (WIDTH - 60) / spanAt(size));

  let x = WIDTH / 2 - spanAt(fitted) / 2;

  context.fillStyle = palette.ink;
  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  const drawPiece = (piece: Piece.Piece, left: number, width: number) => {
    Piece.Pieced.$match(piece, {
      Sign: ({ glyph }) => {
        drawPicture(context, glyphs.get(glyph), {
          size: width,
          x: left + width / 2,
          y,
        });
      },
      Text: ({ text }) => {
        context.fillText(text, left, y + fitted * 0.36);
      },
    });
  };

  context.globalAlpha = line.isStruck ? struckFade : 1;

  for (const piece of line.pieces) {
    const width = widthAt(fitted)(piece);

    drawPiece(piece, x, width);
    x += width + fitted * GAP;
  }

  context.globalAlpha = 1;

  if (line.isStruck) {
    context.fillRect(22, y - 3, WIDTH - 44, 7);
  }
};

const FIRST_LINE = 392;

/** Where a row with nothing under it goes: in the middle of the room left. */
const ONLY_LINE = 432;

/**
 * Two lines of caption are smaller than one, but larger than a long one that
 * has to shrink. The row above moves up to make room for them.
 */
const CAPTION = {
  One: { first: 484, lift: 0, size: 58 },
  Two: { first: 449, lift: 14, size: 50 },
} as const;

const CAPTION_APART = 60;

const CORNER = { size: 92, x: 74, y: 76 };

const paintFace = (
  context: CanvasRenderingContext2D,
  {
    face,
    glyphs,
    isHeld,
    picture,
  }: {
    face: CardText.Face;
    glyphs: Glyphs;
    isHeld: boolean;
    picture: Picture | undefined;
  }
) => {
  const hasTwo = face.lines.length > 1;

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, WIDTH, HEIGHT);
  drawPicture(context, picture, { size: 318, x: WIDTH / 2, y: 180 });

  if (face.hasCorner) {
    // Erases the gap so the paper shows through: on a clone it is pink.
    context.globalCompositeOperation = "destination-out";
    context.beginPath();
    context.arc(CORNER.x, CORNER.y, 58, 0, Math.PI * 2);
    context.fill();
    context.globalCompositeOperation = "source-over";
    drawPicture(context, glyphs.get("Turn"), CORNER);
  }

  const size = hasTwo && !face.hasCorner ? 56 : 70;
  const caption = face.caption.length > 1 ? CAPTION.Two : CAPTION.One;
  const struckFade = isHeld ? HELD_STRUCK_FADE : STRUCK_FADE;
  const isAlone = !hasTwo && Array.isReadonlyArrayEmpty(face.caption);
  const firstLine = isAlone ? ONLY_LINE : FIRST_LINE - caption.lift;

  for (const [index, line] of face.lines.entries()) {
    writeLine(context, glyphs, {
      line,
      size,
      struckFade,
      y: firstLine + index * 94,
    });
  }

  for (const [index, pieces] of face.caption.entries()) {
    writeLine(context, glyphs, {
      line: { isStruck: false, pieces },
      size: caption.size,
      struckFade,
      y: caption.first + index * CAPTION_APART,
    });
  }
};

/** What is drawn and written on a card: repainted when the price changes. */
const faceMaker =
  (
    pictures: ReadonlyMap<string, Picture>,
    glyphs: Glyphs,
    tiltedPictures: ReadonlyMap<string, Picture>
  ) =>
  (kind: Card.Kind) => {
    const canvas = blankCanvas(WIDTH, HEIGHT);
    const context = canvas.getContext("2d");
    const texture = textureOf(canvas);

    let painted = "";

    return {
      destroy: () => {
        texture.destroy(true);
      },
      paint: (
        face: CardText.Face,
        { isHeld, isTilted }: { isHeld: boolean; isTilted: boolean }
      ) => {
        const maybeTilted = pipe(
          Option.fromUndefinedOr(tiltedPictures.get(kind)),
          Option.filter(() => isTilted)
        );

        const key = JSON.stringify({
          face,
          isHeld,
          isTilted: Option.isSome(maybeTilted),
        });

        if (key === painted || context === null) {
          return;
        }

        painted = key;
        paintFace(context, {
          face,
          glyphs,
          isHeld,
          picture: Option.getOrElse(maybeTilted, () => pictures.get(kind)),
        });
        texture.source.update();
      },
      texture,
    };
  };

/** What holds a card, in ink on paper. */
const seal = (picture: Picture | undefined) =>
  textureOf(
    canvasOf(190, 190, (context) => {
      const edge = Marker.rectangle([95, 95], [160, 160], 6);

      Marker.fill(context, edge, { color: palette.ink, seed: 8, wobble: 5 });

      Marker.fill(context, Marker.rectangle([95, 95], [136, 136], 6), {
        color: palette.cream,
        seed: 8,
        wobble: 4,
      });
      drawPicture(context, picture, { size: 112, x: 95, y: 95 });
    })
  );

const badge = (color: string, picture: Picture | undefined) =>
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
        width: 8,
      });
      drawPicture(context, picture, { size: 84, x: 80, y: 78 });
    })
  );

const loadAll = () =>
  Promise.all([
    loadPictures(Drawings.pictures),
    loadPictures<Glyph>(Drawings.glyphs),
    loadPictures(Drawings.tiltedPictures),
  ]);

let loading: ReturnType<typeof loadAll> | undefined;

const loadOnce = () => {
  loading ??= loadAll();

  return loading;
};

/** Cards without text are shown tiny: a thicker border keeps it visible. */
const BARE = { border: 20, picture: 372 };

/**
 * An upright card outside the table, with the same paper, border, shadow and
 * lettering. The canvas has a margin around it so the border is never cut.
 */
export const print = (
  kind: Card.Kind,
  {
    index,
    maybeFace,
  }: { index: number; maybeFace: Option.Option<CardText.Face> }
) => {
  const canvas = blankCanvas(WIDTH + MARGIN * 2, HEIGHT + MARGIN * 2);

  const paint = async () => {
    const [pictures, glyphs] = await loadOnce();
    const context = canvas.getContext("2d");
    const picture = pictures.get(kind);
    const seed = PAPER_SEEDS[index % PAPER_SEEDS.length] ?? 1;

    if (context === null) {
      return;
    }

    context.drawImage(silhouette(palette.ink, 10), -9, 13);
    context.drawImage(
      paper(seed, Option.isSome(maybeFace) ? BORDER : BARE.border),
      0,
      0
    );
    Option.match(maybeFace, {
      onNone: () => {
        drawPicture(context, picture, {
          size: BARE.picture,
          x: center[0],
          y: center[1],
        });
      },
      onSome: (face) => {
        context.drawImage(
          canvasOf(WIDTH, HEIGHT, (written) => {
            paintFace(written, { face, glyphs, isHeld: false, picture });
          }),
          MARGIN,
          MARGIN
        );
      },
    });
  };

  void paint();

  return canvas;
};

export const paintAll = async () => {
  const [pictures, glyphs, tiltedPictures] = await loadOnce();

  return {
    badges: {
      Freeze: badge(palette.violet, glyphs.get("Freeze")),
      Clone: badge(palette.pink, glyphs.get("Clone")),
      Lock: badge(palette.orange, glyphs.get("Lock")),
      Remove: badge(palette.coral, glyphs.get("Remove")),
      Target: badge(palette.teal, glyphs.get("Straighten")),
      Turn: badge(palette.gold, glyphs.get("Turn")),
    },
    bodies: Array.map(PAPER_SEEDS, (seed) => textureOf(paper(seed, BORDER))),
    edge: textureOf(silhouette(palette.ink, 10)),
    glow: textureOf(silhouette("#ffffff", 34)),
    lockVeil: textureOf(lockVeil()),
    makeFace: faceMaker(pictures, glyphs, tiltedPictures),
    seals: {
      Ephemeral: seal(glyphs.get("Ephemeral")),
      Ice: seal(glyphs.get("Freeze")),
      Lock: seal(glyphs.get("Lock")),
    },
  };
};

export type CardArt = Awaited<ReturnType<typeof paintAll>>;
