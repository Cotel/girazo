/** The Chrome DevTools Protocol over one WebSocket, with nothing to install. */

type Params = Record<string, unknown>;

// The protocol answers with a different shape per method.
// oxlint-disable-next-line typescript/no-explicit-any
type Answer = any;

type Listener = (params: Answer, sessionId: string | undefined) => void;

interface Waiting {
  readonly reject: (error: Error) => void;
  readonly resolve: (answer: Answer) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface Cdp {
  readonly close: () => void;
  readonly on: (method: string, listener: Listener) => void;
  readonly send: (
    method: string,
    params?: Params,
    sessionId?: string
  ) => Promise<Answer>;
}

const TIMEOUT_MS = 20_000;

export const connect = async (url: string): Promise<Cdp> => {
  const socket = new WebSocket(url);
  const waiting = new Map<number, Waiting>();
  const listeners = new Map<string, Listener[]>();
  let last = 0;

  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve(), { once: true });
    socket.addEventListener(
      "error",
      () => reject(new Error(`No browser answers at ${url}`)),
      { once: true }
    );
  });

  socket.addEventListener("message", ({ data }) => {
    const { error, id, method, params, result, sessionId } = JSON.parse(
      String(data)
    );

    if (id === undefined) {
      for (const listener of listeners.get(method) ?? []) {
        listener(params, sessionId);
      }

      return;
    }

    const call = waiting.get(id);

    waiting.delete(id);
    clearTimeout(call?.timer);

    if (error === undefined) {
      call?.resolve(result);
    } else {
      call?.reject(new Error(error.message));
    }
  });

  socket.addEventListener("close", () => {
    for (const { reject, timer } of waiting.values()) {
      clearTimeout(timer);
      reject(new Error("The browser closed the connection"));
    }

    waiting.clear();
  });

  return {
    close: () => socket.close(),
    on: (method, listener) => {
      listeners.set(method, [...(listeners.get(method) ?? []), listener]);
    },
    send: (method, params = {}, sessionId = undefined) =>
      new Promise((resolve, reject) => {
        last += 1;

        const id = last;

        const timer = setTimeout(() => {
          waiting.delete(id);
          reject(new Error(`${method} got no answer in ${TIMEOUT_MS} ms`));
        }, TIMEOUT_MS);

        waiting.set(id, { reject, resolve, timer });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      }),
  };
};
