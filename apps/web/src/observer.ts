import { Function } from "effect";

import type * as Session from "./session.ts";

export const connect = (): ((
  save: Session.Save,
  session: Session.Session
) => void) => Function.constVoid;
