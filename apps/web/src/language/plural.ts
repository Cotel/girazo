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
