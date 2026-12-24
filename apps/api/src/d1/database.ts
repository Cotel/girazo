import * as Cloudflare from "@alchemy.run/cloudflare";
import * as RemovalPolicy from "alchemy/RemovalPolicy";

/** Removing this keeps the database and its games: Alchemy only forgets it. */
export const Games = Cloudflare.D1.Database("History", {
  migrations: `${import.meta.dirname}/../../migrations`,
  name: "girazo-history",
}).pipe(RemovalPolicy.retain());
