import type * as Locale from "./locale.ts";

export interface Forms {
  readonly one: string;
  readonly other: string;
}

/** Picks the wording that goes with an amount, by the rules of the language. */
export const make = (locale: Locale.Locale) => {
  const rules = new Intl.PluralRules(locale);

  return (amount: number, { one, other }: Forms) =>
    rules.select(amount) === "one" ? one : other;
};

/** "A, B and C": English does without the last comma. */
export const every = (locale: Locale.Locale) => {
  const list = new Intl.ListFormat(locale === "en" ? "en-GB" : locale);

  return (names: readonly string[]) => list.format(names);
};

/** "A or B", as the language writes it: Spanish says "o" or "u". */
export const either = (locale: Locale.Locale) => {
  const list = new Intl.ListFormat(locale, { type: "disjunction" });

  return (names: readonly string[]) => list.format(names);
};
