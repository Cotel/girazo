import { spawn } from "node:child_process";
import { once } from "node:events";
import * as FileSystem from "node:fs";
import * as Os from "node:os";
import Path from "node:path";

import { Array, String } from "effect";

// Proves the history comes out by changing one import: the deployment, copied
// where the package does not exist, must compile with `history-off.ts` and
// must not with `history.ts`.
const infra = "apps/infra";
const wired = 'from "./history.ts"';
const unwired = 'from "./history-off.ts"';

const root = FileSystem.mkdtempSync(Path.join(Os.tmpdir(), "girazo-removal-"));

const link = (from: string, to: string) => {
  FileSystem.mkdirSync(Path.dirname(to), { recursive: true });
  FileSystem.symlinkSync(FileSystem.realpathSync(from), to);
};

const linkPackages = (directory: string) => {
  const modules = `${infra}/node_modules`;

  for (const name of FileSystem.readdirSync(modules)) {
    if (name.startsWith("@")) {
      for (const scoped of FileSystem.readdirSync(`${modules}/${name}`)) {
        if (`${name}/${scoped}` !== "@girazo/history") {
          link(
            `${modules}/${name}/${scoped}`,
            `${directory}/node_modules/${name}/${scoped}`
          );
        }
      }
    } else if (!name.startsWith(".")) {
      link(`${modules}/${name}`, `${directory}/node_modules/${name}`);
    }
  }
};

const prepare = (name: string) => {
  const workspace = Path.join(root, name);
  const directory = `${workspace}/${infra}`;
  FileSystem.mkdirSync(directory, { recursive: true });
  FileSystem.copyFileSync(
    "tsconfig.base.json",
    `${workspace}/tsconfig.base.json`
  );

  for (const file of FileSystem.readdirSync(infra)) {
    if (file.endsWith(".ts") || file.endsWith(".json")) {
      FileSystem.copyFileSync(`${infra}/${file}`, `${directory}/${file}`);
    }
  }

  linkPackages(directory);

  return directory;
};

const compile = async (directory: string) => {
  const child = spawn("node_modules/.bin/tsrs", [
    "--noEmit",
    "-p",
    `${directory}/tsconfig.json`,
  ]);

  let output = "";

  child.stdout.on("data", (chunk) => {
    output += `${chunk}`;
  });
  child.stderr.on("data", (chunk) => {
    output += `${chunk}`;
  });

  await once(child, "close");

  return { output, status: child.exitCode };
};

const remove = (directory: string) => {
  const stack = `${directory}/alchemy.run.ts`;
  const source = FileSystem.readFileSync(stack, "utf-8");

  if (!source.includes(wired)) {
    throw new Error(`alchemy.run.ts no longer imports ${wired}`);
  }

  FileSystem.writeFileSync(stack, String.replace(wired, unwired)(source));
  FileSystem.rmSync(`${directory}/history.ts`);
};

const failures: string[] = [];

try {
  const without = prepare("without");
  remove(without);
  const control = prepare("control");

  const [removed, kept] = await Promise.all([
    compile(without),
    compile(control),
  ]);

  if (removed.status !== 0) {
    failures.push(
      `it does not compile without the package:\n${removed.output}`
    );
  }

  if (kept.status === 0 || !kept.output.includes("TS2307")) {
    failures.push(
      `the control compiled, so this proves nothing:\n${kept.output}`
    );
  }
} finally {
  FileSystem.rmSync(root, { force: true, recursive: true });
}

if (Array.isReadonlyArrayNonEmpty(failures)) {
  process.stderr.write(
    `The history does not come out cleanly:\n- ${Array.join(failures, "\n- ")}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write("The history comes out by changing one import.\n");
}
