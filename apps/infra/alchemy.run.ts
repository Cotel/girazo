import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Effect, Option } from "effect";

const webRoot = `${import.meta.dirname}/../web`;

// La dirección pública. Sin ella no sale la imagen al compartir el enlace.
const maybeSiteUrl = Option.some("https://girazo.cotel.workers.dev");

/** Solo ficheros estáticos: sin Worker propio, servidor ni base de datos. */
export default Alchemy.Stack(
  "Girazo",
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* deployGirazo() {
    const site = yield* Cloudflare.Website.StaticSite("Web", {
      // Sin terminal de por medio: la variable la pone `env`.
      command: Option.match(maybeSiteUrl, {
        onNone: () => "bun run build",
        onSome: (siteUrl) => `env SITE_URL=${siteUrl} bun run build`,
      }),
      compatibility: { date: "2026-11-24" },
      cwd: webRoot,
      memo: {
        include: ["**/*", "../../packages/rules/src/**", "../../favicon.svg"],
        lockfile: true,
      },
      // Fijo: si se pierde `.alchemy/`, se vuelve a encontrar esta misma web en
      // vez de crear otra con otra dirección.
      name: "girazo",
      // Sin registros de visitas.
      observability: { enabled: false },
      outdir: "dist",
      // Una sola dirección: sin otra por cada versión publicada.
      workersDev: { enabled: true, previewsEnabled: false },
    });

    return { url: site.url };
  })
);
