import type * as Cloudflare from "@alchemy.run/cloudflare";
import type { InputProps } from "alchemy/Input";
import { Context, Layer } from "effect";

/** The files served beside the API: `alchemy.run.ts` gives them to the Worker. */
export class Files extends Context.Service<
  Files,
  InputProps<Pick<Cloudflare.WorkerProps, "assets">>
>()("girazo/Files") {}

export const none = Layer.succeed(Files, {});
