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

// El icono vive en la raíz del repositorio, donde lo busca T3 Code. Va dentro
// del HTML para no tener dos copias.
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

// Lo que solo necesita la web publicada. Quien enseña un enlace pide la imagen
// con la dirección entera: la pone `SITE_URL` al publicar. Sin ella no hay imagen.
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

// `--mode single` deja todo (código, estilos y letras) en un HTML que se abre
// sin red ni servidor.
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
