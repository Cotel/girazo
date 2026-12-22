import { Array, Option, pipe, Schema } from "effect";

export const LocaleSchema = Schema.Literals(["en", "es"]);

export type Locale = typeof LocaleSchema.Type;

/** For anyone who reads none of ours, and for what the page says unscripted. */
export const FALLBACK: Locale = "en";

const isLocale = Schema.is(LocaleSchema);

const languageOf = (tag: string) => tag.toLowerCase().split("-")[0];

/** The first of the reader's languages that the game speaks. */
export const choose = (preferred: readonly string[]): Locale =>
  pipe(
    preferred,
    Array.map(languageOf),
    Array.findFirst(isLocale),
    Option.getOrElse(() => FALLBACK)
  );
