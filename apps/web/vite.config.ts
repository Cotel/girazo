import { readFileSync } from "node:fs";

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

// Link previews need an absolute image address: without `SITE_URL`, no image.
const published = (siteUrl: string | undefined): Plugin => ({
  generateBundle() {
    this.emitFile({
      fileName: "licencias-letras.txt",
      source: `Permanent Marker\n\n${fontLicense("permanent-marker")}\n\nRubik\n\n${fontLicense("rubik")}`,
      type: "asset",
    });
  },
  name: "girazo:published",
  transformIndexHtml: () => [
    inHead("link", { href: "./icono-180.png", rel: "apple-touch-icon" }),
    inHead("link", { href: "./girazo.webmanifest", rel: "manifest" }),
    ...(siteUrl === undefined
      ? []
      : [
          inHead("meta", { content: siteUrl, property: "og:url" }),
          inHead("meta", {
            content: new URL("compartir.jpg", siteUrl).href,
            property: "og:image",
          }),
        ]),
  ],
});

// `--mode single` puts everything in one HTML file that opens without a server.
export default defineConfig(({ mode }) => {
  const single = mode === "single";

  return {
    base: "./",
    build: {
      license: single ? false : { fileName: "licencias.md" },
      outDir: single ? "dist-single" : "dist",
      target: "es2022",
    },
    plugins: single
      ? [favicon, viteSingleFile()]
      : [favicon, published(process.env.SITE_URL)],
    publicDir: single ? false : "public",
  };
});
