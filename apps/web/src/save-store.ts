import { Context, Effect, Layer, Schema } from "effect";
import type { Option } from "effect";

import * as Session from "./session.ts";

// Con otro nombre que las demos de una ronda: abiertas como fichero, comparten
// sitio, y sus partidas no siguen estas reglas.
const KEY = "girazo:partida";

const StoredSchema = Schema.fromJsonString(Session.SaveSchema);

/** La partida guardada en este navegador. */
export class SaveStore extends Context.Service<
  SaveStore,
  {
    readonly load: Effect.Effect<Option.Option<Session.Save>>;
    readonly store: (save: Session.Save) => Effect.Effect<void>;
  }
>()("girazo/SaveStore") {}

// Un navegador puede negar localStorage (ventana privada, fichero local): se
// juega igual, sin guardar.
export const layerLocalStorage = Layer.succeed(SaveStore, {
  load: Effect.try({
    catch: () => null,
    try: () => localStorage.getItem(KEY),
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(StoredSchema)),
    Effect.option
  ),
  store: (save) =>
    Schema.encodeEffect(StoredSchema)(save).pipe(
      Effect.flatMap((text) =>
        Effect.try({
          catch: () => null,
          try: () => {
            localStorage.setItem(KEY, text);
          },
        })
      ),
      Effect.ignore
    ),
});
