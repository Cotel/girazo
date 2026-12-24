import type * as Website from "./website.ts";

// Cloudflare serves the files of the web without running this.
export default {
  fetch: (request: Request, env: Website.Env) => env.API.fetch(request),
};
