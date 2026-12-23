import * as Cloudflare from "@alchemy.run/cloudflare";
import * as RemovalPolicy from "alchemy/RemovalPolicy";

// Kept out of `layer.ts`: the Worker imports that one, and Alchemy must not
// travel inside it.
export const resource = Cloudflare.D1.Database("History", {
  migrations: `${import.meta.dirname}/../../migrations`,
  name: "girazo-history",
}).pipe(RemovalPolicy.retain());
