import { readFileSync } from "node:fs";

import { defineConfig } from "vite";
import type { Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// El icono vive en la raíz del repositorio, donde lo busca T3 Code. Va dentro
// del HTML para no tener dos copias.
const favicon: Plugin = {
  name: "girazo:favicon",
  transformIndexHtml: () => {
    const svg = readFileSync(
      new URL("../../favicon.svg", import.meta.url),
      "base64"
    );

    return [
      {
        attrs: {
          href: `data:image/svg+xml;base64,${svg}`,
          rel: "icon",
          type: "image/svg+xml",
        },
        injectTo: "head",
        tag: "link",
      },
    ];
  },
};

// `--mode single` deja todo (código, estilos y letras) en un HTML que se abre
// sin red ni servidor.
export default defineConfig(({ mode }) => ({
  base: "./",
  build: {
    outDir: mode === "single" ? "dist-single" : "dist",
    target: "es2022",
  },
  plugins: mode === "single" ? [favicon, viteSingleFile()] : [favicon],
}));
