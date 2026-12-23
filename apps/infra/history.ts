import type * as Browser from "@girazo/history/browser";
import type * as Observer from "@girazo/web/observer";

/** The only file that names the package. Without it: `./history-off.ts`. */
export { install } from "@girazo/history/site";

type Fits<Slot, _Part extends Slot> = true;

/** The web build swaps one for the other by path, where no compiler looks. */
export type ObserverFits = Fits<
  typeof Observer.connect,
  typeof Browser.connect
>;
