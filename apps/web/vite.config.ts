import { readFileSync } from "node:fs";

import { Option, Schema } from "effect";
import { defineConfig } from "vite";
import type { HtmlTagDescriptor, Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf-8");

const fontLicense = (font: string) =>
  read(`node_modules/@fontsource/${font}/LICENSE`);

const inHead = (
  tag: string,
  attrs: Record<string, string>
): HtmlTagDescriptor => ({ attrs, injectTo: "head", tag });

// Inlined from the repository root, so there is only one copy of the icon.
const favicon: Plugin = {
  name: "girazo:favicon",
  transformIndexHtml: () => [
    inHead("link", {
      href: `data:image/svg+xml;base64,${Buffer.from(read("../../favicon.svg")).toString("base64")}`,
      rel: "icon",
      type: "image/svg+xml",
    }),
  ],
};

const fontLicenses = () =>
  `Permanent Marker\n\n${fontLicense("permanent-marker")}\n\nRubik\n\n${fontLicense("rubik")}`;

const LIBRARY_LICENSES = "licencias.md";

// The single file travels alone, so the notices go inside it, as a comment.
const notices: Plugin = {
  generateBundle: {
    handler(_options, bundle) {
      const page = bundle["index.html"];
      const libraries = bundle[LIBRARY_LICENSES];

      if (page?.type !== "asset" || libraries?.type !== "asset") {
        this.error("The page or the library licenses are missing");
      }

      const text = `${libraries.source}\n\n${fontLicenses()}`;

      if (text.includes("-->")) {
        this.error("A license would close the comment that holds it");
      }

      page.source = `${page.source}\n<!--\n${text}\n-->\n`;
      Reflect.deleteProperty(bundle, LIBRARY_LICENSES);
    },
    order: "post",
  },
  name: "girazo:notices",
};

// Alchemy builds the Worker of the web with this file too: it has no letters.
const fontNotices: Plugin = {
  applyToEnvironment: ({ name }) => name === "client",
  generateBundle() {
    this.emitFile({
      fileName: "licencias-letras.txt",
      source: fontLicenses(),
      type: "asset",
    });
  },
  name: "girazo:font-notices",
};

const decodeDefinition = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.String)
);

// Link previews need an absolute image address: without one, no image.
const linkPreview = (siteUrl: string) => [
  inHead("meta", { content: siteUrl, property: "og:url" }),
  inHead("meta", {
    content: new URL("compartir.jpg", siteUrl).href,
    property: "og:image",
  }),
];

const published = (): Plugin => {
  let maybeSiteUrl = Option.none<string>();

  return {
    // Alchemy hands its variables over as definitions.
    configResolved({ define }) {
      maybeSiteUrl = decodeDefinition(
        define?.["import.meta.env.VITE_SITE_URL"]
      );
    },
    name: "girazo:published",
    transformIndexHtml: () => [
      inHead("link", { href: "./icono-180.png", rel: "apple-touch-icon" }),
      inHead("link", { href: "./girazo.webmanifest", rel: "manifest" }),
      ...Option.match(maybeSiteUrl, { onNone: () => [], onSome: linkPreview }),
    ],
  };
};

// `--mode single` puts everything in one HTML file that opens without a server.
export default defineConfig(({ mode }) => {
  const single = mode === "single";

  return {
    base: "./",
    build: {
      license: { fileName: LIBRARY_LICENSES },
      outDir: single ? "dist-single" : "dist",
      target: "es2022",
    },
    plugins: single
      ? [favicon, viteSingleFile(), notices]
      : [favicon, fontNotices, published()],
    publicDir: single ? false : "public",
  };
});
