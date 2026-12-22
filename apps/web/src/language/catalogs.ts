import { en } from "./en.ts";
import type { Catalog } from "./en.ts";
import { es } from "./es.ts";
import * as Locale from "./locale.ts";

export const catalogs: Record<Locale.Locale, Catalog> = { en, es };

/** Set once, on load: a browser that changes language reloads to follow. */
export const locale = Locale.choose(globalThis.navigator.languages);

export const words = catalogs[locale];
