import { readFileSync } from "node:fs";
import path from "node:path";

import * as Activation from "@girazo/rules/activation";
import * as Card from "@girazo/rules/card";
import { Array, Option, pipe, Record, String } from "effect";

import * as CardText from "../src/art/card-text.ts";
import * as Drawings from "../src/art/drawings.ts";
import { palette } from "../src/art/palette.ts";
import * as Piece from "../src/art/piece.ts";
import * as CardWords from "../src/language/card-words.ts";
import { words } from "../src/language/catalogs.ts";
import * as Plural from "../src/language/plural.ts";
import * as CardGuide from "./card-guide.ts";

const kinds = Card.KindSchema.literals;

const { names } = words.cards;

const every = Plural.every("es");

interface Look {
  readonly alt: string;
  readonly width: number;
}

// Vite turns small drawings into data, which no longer says their file.
const drawings: Readonly<Record<string, string>> = import.meta.glob(
  "../src/art/svg/*.svg",
  { eager: true, import: "default" }
);

const fileOf = (drawing: string) =>
  pipe(
    Record.toEntries(drawings),
    Array.findFirst(([, other]) => other === drawing),
    Option.map(([file]) => path.basename(file)),
    Option.getOrThrow
  );

const image = (drawing: string, { alt, width }: Look) =>
  `<img src="cartas/${fileOf(drawing)}" width="${width}" alt="${alt}">`;

const picture = (kind: Card.Kind, width: number) =>
  image(Drawings.pictures[kind], { alt: names[kind], width });

const icon = (glyph: Drawings.Glyph, width = 24) =>
  image(Drawings.glyphs[glyph], { alt: words.cards.signs[glyph], width });

// The ink of the drawings cannot be seen on a dark page.
const onPaper = (file: string) =>
  readFileSync(
    new URL(`../src/art/svg/${file}`, import.meta.url),
    "utf-8"
  ).replace(
    'viewBox="0 0 100 100">',
    `viewBox="-14 -14 128 128"><rect x="-14" y="-14" width="128" height="128" rx="22" fill="${palette.cream}"/>`
  );

const shown = [
  ...Array.map(kinds, (kind) => Drawings.pictures[kind]),
  ...Array.map(Record.keys(CardGuide.signs), (glyph) => Drawings.glyphs[glyph]),
];

export const images = Array.map(Array.map(shown, fileOf), (file) => ({
  drawing: onPaper(file),
  file,
}));

const written = (pieces: readonly Piece.Piece[]) =>
  pipe(
    pieces,
    Array.map(
      Piece.Pieced.$match({
        Sign: ({ glyph }) => icon(glyph),
        Text: ({ text }) => text,
      })
    ),
    Array.join(" "),
    (line) => line.replaceAll(/ (?=[:,])/gu, "")
  );

const termsOf = (kind: Card.Kind) =>
  Activation.printedTerms(kind, { edition: "Current" });

const printed = (kind: Card.Kind) => {
  const { caption, lines } = CardText.face(kind, termsOf(kind), false);

  return pipe(
    [
      ...Array.map(lines, ({ pieces }) => written(pieces)),
      Array.join(Array.map(caption, written), " "),
    ],
    Array.filter((line) => line !== ""),
    Array.join("<br>")
  );
};

const explained = (kind: Card.Kind) => {
  const terms = termsOf(kind);
  const { gain, note } = CardWords.of(words, kind, terms);
  const clauses = CardText.clauses(kind, terms);

  const effects = Array.match(clauses, {
    onEmpty: () => [
      `${words.state.whenTilted} ${String.uncapitalize(Array.join(gain, " "))}`,
    ],
    onNonEmpty: Array.map(({ spoken }) => spoken),
  });

  return Array.join([Array.join(effects, " O bien: "), note], " ").trim();
};

const isOffered = (kind: Card.Kind) =>
  Array.some(Card.RewardSchema.literals, (reward) => reward === kind);

const origin = (kind: Card.Kind) => {
  const copies = Array.filter(
    Card.starterDeck,
    (starter) => starter === kind
  ).length;

  return pipe(
    [
      Option.liftPredicate(`Inicial ×${copies}`, () => copies > 0),
      Option.liftPredicate("Ofertas", () => isOffered(kind)),
    ],
    Array.getSomes,
    Array.join(" · ")
  );
};

const anchor = (title: string) =>
  `#${title.toLowerCase().replaceAll(" ", "-")}`;

const link = (title: string) => `[${title}](${anchor(title)})`;

const row = (cells: readonly string[]) => `| ${Array.join(cells, " | ")} |`;

const table = (
  heads: readonly string[],
  rows: readonly (readonly string[])[]
) =>
  Array.join(
    [row(heads), row(Array.map(heads, () => "---")), ...Array.map(rows, row)],
    "\n"
  );

const section = (kind: Card.Kind) => {
  const { detail, partners, reason } = CardGuide.guides[kind];
  const partnerLinks = Array.map(partners, (partner) => link(names[partner]));

  return `### ${names[kind]}

${picture(kind, 72)}

**${origin(kind)}.** ${explained(kind)}

- ${detail}
- Combina con ${every(partnerLinks)}: ${reason}`;
};

const inGroup = (group: CardGuide.Group) =>
  Array.filter(
    Record.keys(CardGuide.guides),
    (kind) => CardGuide.guides[kind].group === group
  );

const chapter = (group: CardGuide.Group) => {
  const { intro, title } = CardGuide.groups[group];

  return Array.join(
    [`## ${title}`, intro, ...Array.map(inGroup(group), section)],
    "\n\n"
  );
};

const groupNames = Record.keys(CardGuide.groups);

const summary = table(
  ["Dibujo", "Carta", "Lo que lleva escrito", "Grupo", "Dónde sale"],
  Array.map(Array.flatMap(groupNames, inGroup), (kind) => [
    picture(kind, 44),
    link(names[kind]),
    printed(kind),
    link(CardGuide.groups[CardGuide.guides[kind].group].title),
    origin(kind),
  ])
);

const legend = table(
  ["Icono", "Significa", "Qué es"],
  Array.map(Record.toEntries(CardGuide.signs), ([glyph, meaning]) => [
    icon(glyph, 32),
    words.cards.signs[glyph],
    meaning,
  ])
);

export const document = `<!-- Lo escribe \`bun run cards\`. No lo edites aquí: los detalles y las combinaciones están en apps/web/test/card-guide.ts y lo demás sale del juego. -->

# Cartas de Girazo

Son ${kinds.length}. El mazo inicial tiene ${Card.starterDeck.length} cartas y en la tienda se ofrecen ${Card.RewardSchema.literals.length}: todas menos Ojo y Estrella.

- [Todas las cartas](#todas-las-cartas)
- [Iconos y palabras](#iconos-y-palabras)
${Array.join(
  Array.map(groupNames, (group) => `- ${link(CardGuide.groups[group].title)}`),
  "\n"
)}

## Todas las cartas

Los costes son los del principio del turno, con el precio en 1. «Inicial» dice cuántas copias lleva el mazo con el que empiezas.

${summary}

## Iconos y palabras

Antes de los dos puntos va el coste. Después, el efecto.

${legend}

**Precio.** Empieza en 1 cada turno y es el mismo para toda la mesa. Sube 1 por cada carta que enderezas pagando y cada vez que pagas con Nube. Se paga con lo que diga cada carta: puntos, hielo o cartas. Arco y la enderezada gratis ni lo pagan ni lo suben.

${Array.join(Array.map(groupNames, chapter), "\n\n")}
`;
