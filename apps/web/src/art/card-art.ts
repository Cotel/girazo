import type * as Card from "@girazo/rules/card";
import * as Round from "@girazo/rules/round";
import { Array, Option, Record } from "effect";
import { Texture } from "pixi.js";

import * as CardText from "./card-text.ts";
import * as Drawings from "./drawings.ts";
import type { Glyph } from "./drawings.ts";
import * as Marker from "./marker.ts";
import { palette } from "./palette.ts";

export const HEIGHT = 560;

export const WIDTH = 400;

const MARGIN = 30;

/** Por debajo de este largo, en píxeles, la carta usa la letra grande. */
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

const PAPER_SEEDS = [1, 4, 7];

const TILTS = [-0.05, 0.045, -0.03, 0.055, -0.045, 0.03, -0.035];

/** Lo torcida que queda una carta, en radianes: siempre igual para la misma. */
export const tiltOf = (index: number) => TILTS[index % TILTS.length] ?? 0;

type Glyphs = ReadonlyMap<string, Picture>;

const GAP = 0.18;

const setFont = (context: CanvasRenderingContext2D, size: number) => {
  context.font = `${size}px ${FONT}`;
};

/** Escribe letra y signos seguidos y centrados, sin salirse de la carta. */
const writeLine = (
  context: CanvasRenderingContext2D,
  glyphs: Glyphs,
  { line, size, y }: { line: CardText.Line; size: number; y: number }
) => {
  const widthAt = (fontSize: number) => (piece: CardText.Piece) => {
    setFont(context, fontSize);

    return CardText.Pieced.$match(piece, {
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

  const drawPiece = (piece: CardText.Piece, left: number, width: number) => {
    CardText.Pieced.$match(piece, {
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

  // Tachada, la fila se apaga un poco para que la raya no se coma la cifra.
  context.globalAlpha = line.isStruck ? 0.62 : 1;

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

const CORNER = { size: 92, x: 74, y: 76 };

const paintFace = (
  context: CanvasRenderingContext2D,
  {
    face,
    glyphs,
    picture,
  }: { face: CardText.Face; glyphs: Glyphs; picture: Picture | undefined }
) => {
  const hasTwo = face.lines.length > 1;

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, WIDTH, HEIGHT);
  drawPicture(context, picture, { size: 318, x: WIDTH / 2, y: 180 });

  if (face.hasCorner) {
    // Se borra el hueco para que asome el papel, que en un clon es rosa.
    context.globalCompositeOperation = "destination-out";
    context.beginPath();
    context.arc(CORNER.x, CORNER.y, 58, 0, Math.PI * 2);
    context.fill();
    context.globalCompositeOperation = "source-over";
    drawPicture(context, glyphs.get("Turn"), CORNER);
  }

  const size = hasTwo && !face.hasCorner ? 56 : 70;

  for (const [index, line] of face.lines.entries()) {
    writeLine(context, glyphs, { line, size, y: FIRST_LINE + index * 94 });
  }

  if (Array.isReadonlyArrayNonEmpty(face.caption)) {
    writeLine(context, glyphs, {
      line: {
        isStruck: false,
        pieces: face.caption,
      },
      size: 58,
      y: FIRST_LINE + 92,
    });
  }
};

/** Lo dibujado y escrito en una carta: se repinta cuando cambia el precio. */
const faceMaker =
  (pictures: ReadonlyMap<string, Picture>, glyphs: Glyphs) =>
  (kind: Card.Kind) => {
    const canvas = blankCanvas(WIDTH, HEIGHT);
    const context = canvas.getContext("2d");
    const texture = textureOf(canvas);

    let painted = "";

    return {
      destroy: () => {
        texture.destroy(true);
      },
      paint: (face: CardText.Face) => {
        const key = JSON.stringify(face);

        if (key === painted || context === null) {
          return;
        }

        painted = key;
        paintFace(context, { face, glyphs, picture: pictures.get(kind) });
        texture.source.update();
      },
      texture,
    };
  };

/** Un signo pintado de crema, para las cintas oscuras. */
const inCream = (picture: Picture | undefined, size: number) =>
  canvasOf(size, size, (context) => {
    drawPicture(context, picture, { size, x: size / 2, y: size / 2 });
    context.globalCompositeOperation = "source-in";
    context.fillStyle = palette.cream;
    context.fillRect(0, 0, size, size);
  });

const strapMaker = (glyphs: Glyphs) => {
  const flake = inCream(glyphs.get("Freeze"), 72);

  return (text: string) =>
    textureOf(
      canvasOf(HEIGHT + 40, 130, (context) => {
        Marker.fill(
          context,
          Marker.rectangle([HEIGHT / 2 + 20, 65], [HEIGHT + 16, 96], 6),
          { color: palette.ink, seed: 8, wobble: 5 }
        );
        context.drawImage(flake, 40, 29);
        context.fillStyle = palette.cream;
        context.font = '70px "Permanent Marker"';
        context.textBaseline = "middle";
        context.fillText(text, 126, 70, HEIGHT - 122);
      })
    );
};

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
  ]);

let loading: ReturnType<typeof loadAll> | undefined;

const loadOnce = () => {
  loading ??= loadAll();

  return loading;
};

/** Sin texto, la carta va muy pequeña: el borde se engorda para que se vea. */
const BARE = { border: 20, picture: 372 };

/**
 * Una carta de pie fuera de la mesa, con el mismo papel, borde, sombra y letra.
 * Va en un lienzo con margen alrededor, para que no se corte el borde.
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
            paintFace(written, { face, glyphs, picture });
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

/** Todas las texturas, pintadas cuando ya han cargado letras y dibujos. */
export const paintAll = async () => {
  const [pictures, glyphs] = await loadOnce();

  const strap = strapMaker(glyphs);

  return {
    badges: {
      Freeze: badge(palette.violet, glyphs.get("Freeze")),
      Clone: badge(palette.pink, glyphs.get("Clone")),
      Remove: badge(palette.coral, glyphs.get("Remove")),
      Target: badge(palette.teal, glyphs.get("Straighten")),
      Turn: badge(palette.gold, glyphs.get("Turn")),
    },
    bodies: Array.map(PAPER_SEEDS, (seed) => textureOf(paper(seed, BORDER))),
    edge: textureOf(silhouette(palette.ink, 10)),
    glow: textureOf(silhouette("#ffffff", 34)),
    makeFace: faceMaker(pictures, glyphs),
    strap: (throughTurn: number) =>
      strap(
        throughTurn > Round.TURNS
          ? "hasta el final"
          : `fin turno ${throughTurn}`
      ),
  };
};

export type CardArt = Awaited<ReturnType<typeof paintAll>>;
