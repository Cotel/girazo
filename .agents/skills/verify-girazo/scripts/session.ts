/** The files of a session and the processes it started, always by number. */
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

export const repo = resolve(import.meta.dirname, "../../../..");

export const root = join(repo, ".verify");

export interface Process {
  readonly pid: number;
  /** A number can be reused: together with its start, it cannot. */
  readonly started: string;
}

export interface ViewFile {
  readonly device: Device;
  readonly language: "en" | "es";
  readonly name: string;
  readonly phone: boolean;
  readonly still: boolean;
  readonly targetId: string;
}

/** The screen each kind of view has. */
export const SIZES = {
  desktop: { deviceScaleFactor: 1, height: 800, mobile: false, width: 1280 },
  phone: { deviceScaleFactor: 2, height: 844, mobile: true, width: 390 },
  small: { deviceScaleFactor: 2, height: 568, mobile: true, width: 320 },
} as const;

export type Device = keyof typeof SIZES;

export interface SessionFile {
  readonly browser: Process;
  readonly devtools: string;
  readonly keeper: Process;
  readonly name: string;
  readonly server: Process | null;
  readonly sources: string;
  readonly target: string;
  readonly url: string;
  readonly views: readonly ViewFile[];
}

export const startOf = (pid: number) => {
  try {
    return execFileSync("ps", ["-o", "lstart=", "-p", `${pid}`], {
      encoding: "utf-8",
      env: { ...process.env, LC_ALL: "C" },
    }).trim();
  } catch {
    return "";
  }
};

export const identify = (pid: number): Process => ({
  pid,
  started: startOf(pid),
});

export const isAlive = ({ pid, started }: Process) =>
  started !== "" && startOf(pid) === started;

const signal = (pid: number, name: NodeJS.Signals) => {
  try {
    process.kill(pid, name);
  } catch {
    // It ended on its own.
  }
};

/** Ends one process, and its group if it leads one. Never by name. */
export const end = async (it: Process, { group }: { group: boolean }) => {
  const target = group ? -it.pid : it.pid;

  for (const name of ["SIGTERM", "SIGKILL"] as const) {
    if (!isAlive(it)) {
      return;
    }

    signal(target, name);

    for (let waited = 0; waited < 5000 && isAlive(it); waited += 100) {
      await sleep(100);
    }
  }
};

export const folderOf = (name: string) => join(root, name);

const fileOf = (name: string) => join(folderOf(name), "session.json");

export const save = (session: SessionFile) => {
  const file = fileOf(session.name);

  // Whoever waits for this file must never read half of it.
  writeFileSync(`${file}.new`, JSON.stringify(session, null, 2));
  renameSync(`${file}.new`, file);
};

export const load = (name: string): SessionFile | null =>
  existsSync(fileOf(name))
    ? JSON.parse(readFileSync(fileOf(name), "utf-8"))
    : null;

export const all = (): readonly SessionFile[] =>
  existsSync(root)
    ? readdirSync(root).flatMap((name) => load(name) ?? [])
    : [];

export const live = () =>
  all().filter(({ browser, keeper }) => isAlive(browser) || isAlive(keeper));

/** The one named, or the only one running. */
export const pick = (name: string | undefined): SessionFile => {
  const running = live();

  if (name !== undefined) {
    const found = running.find((session) => session.name === name);

    if (found === undefined) {
      throw new Error(`No session "${name}" is running`);
    }

    return found;
  }

  const [only, ...others] = running;

  if (only === undefined) {
    throw new Error('Nothing is running. Start with "launch"');
  }

  if (others.length > 0) {
    throw new Error(
      `Several sessions are running: ${running.map((session) => session.name).join(", ")}. Say which with --session`
    );
  }

  return only;
};

/** Every command leaves its line, so a proof can be told step by step. */
export const note = (name: string, entry: object) => {
  mkdirSync(folderOf(name), { recursive: true });
  appendFileSync(
    join(folderOf(name), "log.jsonl"),
    `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`
  );
};

/** What this computer needs and the repository must not know. */
export interface Computer {
  readonly browser?: string;
  readonly env?: Readonly<Record<string, string>>;
}

export const computerFile = join(
  process.env["XDG_CONFIG_HOME"] ?? join(homedir(), ".config"),
  "verify-girazo.json"
);

export const computer = (): Computer =>
  existsSync(computerFile)
    ? JSON.parse(readFileSync(computerFile, "utf-8"))
    : {};
