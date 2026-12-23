/**
 * The process that owns a session: it starts the browser and the server, holds
 * each view as a phone or a desktop, and ends them when it is told to or when
 * nobody has used them for a while.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, openSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import * as Cdp from "./cdp.ts";
import * as Session from "./session.ts";

export const PUBLISHED = "https://girazo.cotel.workers.dev/";

export const TARGETS = ["single", "file", "dev", "web"];

const SAVE_KEY = "girazo:partida";

const GAMES_PATH = "/api/games";

const IDLE_MINUTES = 30;

export interface Order {
  /** Where the published game is, if not at its own address. */
  readonly at: string | null;
  readonly name: string;
  readonly saveText: string | null;
  /** Lets the games played reach the history of the site. */
  readonly sendsGames: boolean;
  readonly target: string;
  readonly views: readonly Omit<Session.ViewFile, "targetId">[];
}

const webApp = join(Session.repo, "apps/web");

const newest = (folder: string): number =>
  Math.max(
    ...readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => statSync(join(entry.parentPath, entry.name)).mtimeMs)
  );

/** Changes when the game does: a build older than its sources proves nothing. */
export const sourcesNow = () =>
  `${Math.max(newest(join(webApp, "src")), newest(join(Session.repo, "packages/rules/src")), statSync(join(webApp, "index.html")).mtimeMs)}`;

const playwrightFolders = [
  process.env["PLAYWRIGHT_BROWSERS_PATH"] ?? "",
  join(homedir(), ".cache/ms-playwright"),
  join(homedir(), "Library/Caches/ms-playwright"),
];

const inPlaywright = () =>
  playwrightFolders
    .filter((folder) => folder !== "" && existsSync(folder))
    .flatMap((folder) =>
      readdirSync(folder)
        .filter((name) => name.startsWith("chromium"))
        // The headless one is lighter, and its name sorts last.
        .toSorted()
        .toReversed()
        .flatMap((name) =>
          readdirSync(join(folder, name), { recursive: true })
            .map(String)
            .filter((path) =>
              /(?:^|\/)(?:chrome-headless-shell|chrome|Chromium)$/u.test(path)
            )
            .map((path) => join(folder, name, path))
        )
    )
    .filter((path) => statSync(path).isFile());

const onPath = () =>
  ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]
    .flatMap((name) =>
      (process.env["PATH"] ?? "").split(":").map((folder) => join(folder, name))
    )
    .concat("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    .filter((path) => existsSync(path));

export const findBrowser = () => {
  const { browser } = Session.computer();

  const found =
    process.env["GIRAZO_BROWSER"] ?? browser ?? inPlaywright()[0] ?? onPath()[0];

  if (found === undefined || !existsSync(found)) {
    throw new Error(
      `No Chrome or Chromium found${found === undefined ? "" : ` at ${found}`}. Set GIRAZO_BROWSER to one, or install one outside the project: bunx playwright install chromium-headless-shell`
    );
  }

  return found;
};

export const browserEnv = () => ({ ...process.env, ...Session.computer().env });

/** A browser with a missing library ends without a word. */
export const missingLibraries = (browser: string) => {
  if (process.platform !== "linux") {
    return [];
  }

  try {
    return execFileSync("ldd", [browser], {
      encoding: "utf-8",
      env: browserEnv(),
    })
      .split("\n")
      .filter((line) => line.includes("not found"))
      .map((line) => line.trim().split(" ")[0] ?? "");
  } catch {
    return [];
  }
};

const flags = (profile: string) => [
  "--remote-debugging-port=0",
  `--user-data-dir=${profile}`,
  "--headless",
  "--mute-audio",
  "--no-first-run",
  "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  ...(process.platform === "linux"
    ? [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ]
    : []),
  "about:blank",
];

const until = async <A>(
  what: string,
  seconds: number,
  attempt: () => A | null | Promise<A | null>
): Promise<A> => {
  const stopAt = Date.now() + seconds * 1000;

  while (Date.now() < stopAt) {
    const got = await attempt();

    if (got !== null) {
      return got;
    }

    await sleep(50);
  }

  throw new Error(`${what} was not ready after ${seconds} s`);
};

/** Vite refuses two equal builds at once: this one waits for its turn. */
const buildInto = (folder: string, vite: string) => {
  const { status, stderr, stdout } = spawnSync(
    vite,
    ["build", "--mode", "single", "--outDir", folder, "--emptyOutDir"],
    { cwd: webApp, encoding: "utf-8" }
  );

  if (status === 0) {
    return true;
  }

  if (stderr.includes("Found another Vite build")) {
    return null;
  }

  throw new Error(`The game does not build:\n${stdout}\n${stderr}`);
};

/**
 * Opened as a file, some reloads find the storage of Chromium empty until the
 * next one, with any page and not only this. Served, that does not happen.
 */
const serve = (page: string) =>
  new Promise<string>((resolve, reject) => {
    const server = createHttpServer(({ url }, answer) => {
      if (url === "/") {
        answer.setHeader("content-type", "text/html; charset=utf-8");
        answer.end(readFileSync(page));
      } else {
        answer.writeHead(404).end();
      }
    });

    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      resolve(
        `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/`
      );
    });
  });

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();

    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      server.close(() =>
        resolve(
          typeof address === "object" && address !== null ? address.port : 0
        )
      );
    });
  });

/**
 * Draws a few frames a second, and none while a picture is taken or nobody is
 * using the game: without a graphics card, each page would keep several cores
 * busy for nothing. `time` is how far the animations have got, which is not what
 * the clock says, and asking for it is what keeps them going.
 */
const frames = () => {
  const GAP = 150;
  const FORGOTTEN = 10_000;
  // GSAP counts a frame longer than this as a short one.
  const LONGEST = 500;
  const held = new Map<number, FrameRequestCallback>();
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const state = { isHeld: false, time: 0, used: performance.now() };
  let last = 0;

  const next = globalThis.requestAnimationFrame.bind(globalThis);
  const forget = globalThis.cancelAnimationFrame.bind(globalThis);
  const asked = new Map<number, number>();

  // The browser's own frame at the end is what waits for the last one to be
  // drawn. With the timer alone they pile up, and a picture never gets its turn.
  const draw = (id: number, callback: FrameRequestCallback) => {
    asked.set(
      id,
      next((now) => {
        asked.delete(id);
        callback(now);
      })
    );
  };

  globalThis.requestAnimationFrame = (callback) => {
    last += 1;

    const id = last;

    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id);

        if (
          state.isHeld ||
          performance.now() - state.used > FORGOTTEN
        ) {
          held.set(id, callback);
        } else {
          draw(id, callback);
        }
      }, GAP)
    );

    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    clearTimeout(timers.get(id));
    forget(asked.get(id) ?? 0);
    timers.delete(id);
    asked.delete(id);
    held.delete(id);
  };

  const goOn = () => {
    state.used = performance.now();

    if (state.isHeld) {
      return;
    }

    const waiting = [...held];

    held.clear();

    for (const [id, callback] of waiting) {
      draw(id, callback);
    }
  };

  let before = performance.now();

  const count = (now: number) => {
    const gap = now - before;

    before = now;
    state.time += (gap > LONGEST ? 33 : gap) / 1000;
    requestAnimationFrame(count);
  };

  requestAnimationFrame(count);
  Object.assign(globalThis, {
    verifyFrames: {
      hold: () => {
        state.isHeld = true;
      },
      release: () => {
        state.isHeld = false;
        goOn();
      },
      time: () => {
        goOn();

        return state.time;
      },
    },
  });
};

/**
 * Tells the game that the site took what it sends, and lets nothing out. Done
 * inside the page, it also holds while it closes, and leaves no failed request.
 */
const keepGamesIn = (path: string) => {
  const fetchOutside = globalThis.fetch.bind(globalThis);

  globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input;

    return new URL(url, location.href).pathname === path
      ? Promise.resolve(new Response(null, { status: 204 }))
      : fetchOutside(input, init);
  };
};

/** The history has no names: this is how to find a test game in it later. */
const noteGamesSent = (cdp: Cdp.Cdp, session: string, view: string, name: string) => {
  const sent = new Map<string, string>();

  cdp.on("Network.requestWillBeSent", ({ request, requestId }, from) => {
    if (from === session && new URL(request.url).pathname === GAMES_PATH) {
      sent.set(requestId, JSON.parse(request.postData ?? "{}").id);
    }
  });
  cdp.on("Network.responseReceived", ({ requestId, response }, from) => {
    if (from === session && sent.has(requestId)) {
      Session.note(name, {
        sentGame: sent.get(requestId),
        status: response.status,
        view,
      });
    }
  });
};

const openView = async (
  cdp: Cdp.Cdp,
  { name, saveText, sendsGames, view, url }: {
    name: string;
    saveText: string | null;
    sendsGames: boolean;
    url: string;
    view: Order["views"][number];
  }
): Promise<Session.ViewFile> => {
  const { browserContextId } = await cdp.send("Target.createBrowserContext");

  const { targetId } = await cdp.send("Target.createTarget", {
    browserContextId,
    url: "about:blank",
  });

  const { sessionId } = await cdp.send("Target.attachToTarget", {
    flatten: true,
    targetId,
  });

  const send = (method: string, params = {}) =>
    cdp.send(method, params, sessionId);

  const evaluate = async (expression: string) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true })).result
      .value;

  const language = view.language === "es" ? "es-ES" : "en-US";
  const size = Session.SIZES[view.phone ? "phone" : "desktop"];

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", size);
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setLocaleOverride", { locale: language });
  await send("Emulation.setUserAgentOverride", {
    acceptLanguage: language,
    userAgent: await evaluate("navigator.userAgent"),
  });
  await send("Emulation.setTouchEmulationEnabled", {
    enabled: view.phone,
    ...(view.phone ? { maxTouchPoints: 5 } : {}),
  });
  await send("Emulation.setEmulatedMedia", {
    features: [
      {
        name: "prefers-reduced-motion",
        value: view.still ? "reduce" : "no-preference",
      },
    ],
  });
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(${frames.toString()})()`,
  });

  await send("Network.enable");

  if (sendsGames) {
    noteGamesSent(cdp, sessionId, view.name, name);
  } else {
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(${keepGamesIn.toString()})(${JSON.stringify(GAMES_PATH)})`,
    });
    // For anything that does not go through `fetch`.
    await send("Network.setBlockedURLs", { urls: [`*${GAMES_PATH}*`] });
  }

  // The way a returning player finds it: the save is there before the game.
  const seeded =
    saveText === null
      ? null
      : await send("Page.addScriptToEvaluateOnNewDocument", {
          source: `localStorage.setItem(${JSON.stringify(SAVE_KEY)}, ${JSON.stringify(saveText)})`,
        });

  const { errorText } = await send("Page.navigate", { url });

  if (errorText !== undefined) {
    throw new Error(`${url} did not open: ${errorText}`);
  }

  await until(`The table in ${view.name}`, 40, async () =>
    (await evaluate(
      "document.querySelectorAll('#table button').length > 0 && document.fonts.status === 'loaded'"
    ))
      ? true
      : null
  );

  // Only the first time: a reload must find what the game itself saved.
  if (seeded !== null) {
    await send("Page.removeScriptToEvaluateOnNewDocument", seeded);
  }

  return { ...view, targetId };
};

export const keep = async (order: Order) => {
  const folder = Session.folderOf(order.name);
  const profile = join(folder, "profile");
  const build = join(folder, "build");
  const log = openSync(join(folder, "processes.log"), "a");
  const mine: Session.Process[] = [];

  let isLeaving = false;

  const leave = async (code: number) => {
    if (isLeaving) {
      return;
    }

    isLeaving = true;

    for (const child of mine) {
      await Session.end(child, { group: true });
    }

    // Scratch only: the pictures and the log stay.
    for (const scratch of [profile, build]) {
      rmSync(scratch, { force: true, recursive: true });
    }

    process.exit(code);
  };

  // A group of its own, so ending it takes its helpers with it.
  const start = (
    command: string,
    parameters: readonly string[],
    options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}
  ) => {
    const child = spawn(command, parameters, {
      ...options,
      detached: true,
      stdio: ["ignore", log, log],
    });

    child.once("error", (error) => {
      console.error(error.message);
      void leave(1);
    });
    child.once("exit", (code) => {
      if (!isLeaving) {
        console.error(`${command} ended on its own (${code})`);
        void leave(1);
      }
    });

    const known = Session.identify(child.pid ?? 0);

    mine.push(known);

    return known;
  };

  process.once("SIGTERM", () => void leave(0));
  process.once("SIGINT", () => void leave(0));

  try {
    const browserPath = findBrowser();
    const missing = missingLibraries(browserPath);

    if (missing.length > 0) {
      throw new Error(
        `The browser cannot start: this computer lacks ${missing.join(", ")}. Install them, or put {"env": {"LD_LIBRARY_PATH": "<folder with them>"}} in ${Session.computerFile}`
      );
    }

    const sources = sourcesNow();
    const vite = join(webApp, "node_modules/.bin/vite");
    let server: Session.Process | null = null;
    let url = order.at ?? PUBLISHED;

    if (order.target === "single" || order.target === "file") {
      await until("The build of another session", 60, () =>
        buildInto(build, vite)
      );

      const page = join(build, "index.html");

      url =
        order.target === "file" ? pathToFileURL(page).href : await serve(page);
    }

    if (order.target === "dev") {
      const port = await freePort();

      url = `http://127.0.0.1:${port}/`;
      server = start(
        vite,
        ["--host", "127.0.0.1", "--port", `${port}`, "--strictPort"],
        { cwd: webApp }
      );
      await until("The server", 30, () =>
        fetch(url).then(
          (answer) => (answer.ok ? true : null),
          () => null
        )
      );
    }

    const browser = start(browserPath, flags(profile), { env: browserEnv() });
    const portFile = join(profile, "DevToolsActivePort");

    const devtools = await until("The browser", 20, () => {
      const [port, path] = existsSync(portFile)
        ? readFileSync(portFile, "utf-8").split("\n")
        : [];

      return port && path ? `ws://127.0.0.1:${port}${path}` : null;
    });

    const cdp = await Cdp.connect(devtools);

    const views = await Promise.all(
      order.views.map((view) =>
        openView(cdp, {
          name: order.name,
          saveText: order.saveText,
          sendsGames: order.sendsGames,
          url,
          view,
        })
      )
    );

    Session.save({
      browser,
      devtools,
      keeper: Session.identify(process.pid),
      name: order.name,
      server,
      sources,
      target: order.target,
      url,
      views,
    });

    while (true) {
      await sleep(15_000);

      const used = statSync(join(folder, "log.jsonl")).mtimeMs;

      if (Date.now() - used > IDLE_MINUTES * 60_000) {
        console.error(`Nobody used it for ${IDLE_MINUTES} minutes`);
        await leave(0);
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    await leave(1);
  }
};
