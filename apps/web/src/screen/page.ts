import * as Catalogs from "../language/catalogs.ts";
import { byId } from "./element.ts";

const { locale, words } = Catalogs;

/**
 * Writes what index.html leaves blank. Its head stays in English for search
 * engines and link previews, which read the file as it is.
 */
export const write = () => {
  document.documentElement.lang = locale;
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute("content", words.page.description);

  byId("skip").textContent = words.tutorial.skip;
  byId("help").ariaLabel = words.help.title;
  byId("table").ariaLabel = words.page.table;
  byId("panel").ariaLabel = words.page.play;
  byId("turn-label").textContent = words.scoreboard.turn;
  byId("price-label").textContent = words.scoreboard.straighten;

  const progress = byId("progress-open");

  progress.ariaLabel = words.progress.open;
  progress.title = words.progress.open;
};
