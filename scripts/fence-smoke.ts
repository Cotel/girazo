import { spawn } from "node:child_process";
import { once } from "node:events";
import { rmSync, writeFileSync } from "node:fs";

import { Array, String } from "effect";

// Proves the fence bites: it writes deliberate mistakes into every project and
// requires oxlint and tsrs to reject them.
const projects = [
  { directory: "scripts", tsconfig: "tsconfig.json" },
  {
    directory: "packages/rules/src",
    tsconfig: "packages/rules/tsconfig.json",
  },
  {
    directory: "packages/history/src",
    tsconfig: "packages/history/tsconfig.json",
  },
  { directory: "apps/api/src", tsconfig: "apps/api/tsconfig.json" },
  { directory: "apps/web/src", tsconfig: "apps/web/tsconfig.json" },
];

const lintProbe = `import { Effect, Option } from "effect";

export const today = () => new Date();

export const roll = () => Math.random();

export const chained = (input: string) => input as unknown as number;

export const isNone = (value: Option.Option<number>) => value._tag === "None";

export const lookup = Effect.gen(function* lookupValue() {
  const value = yield* Effect.succeed(1);
  return value;
});

export const floating = Effect.gen(function* floatingProgram() {
  Effect.log("dropped");

  yield* Effect.void;
});
`;

const expectedLintRules = [
  "effecttsgo(global-date)",
  "effecttsgo(floating-effect)",
  "eslint(no-restricted-properties)",
  "effect(separate-yields-from-the-return)",
  "anti-slop(no-chained-type-assertions)",
  "anti-slop-effect(no-manual-tag-comparison)",
];

const typeProbe = `export const broken: number = "not a number";
`;

const restrictedImports = "eslint(no-restricted-imports)";

const relativeImports = "workspace(relative-imports-stay-inside)";

const boundaries = [
  {
    allowed: ["./card.ts", "effect/Option"],
    directory: "packages/rules/src",
    refused: [
      { rule: restrictedImports, specifier: "pixi.js" },
      { rule: restrictedImports, specifier: "gsap" },
      { rule: restrictedImports, specifier: "node:fs" },
      { rule: restrictedImports, specifier: "effect/http/HttpClient" },
      { rule: restrictedImports, specifier: "@girazo/web/main" },
      { rule: relativeImports, specifier: "../../../apps/web/src/main.ts" },
    ],
  },
  {
    allowed: [
      "./main.ts",
      "@girazo/rules/round",
      "@girazo/history/recorder",
      "pixi.js",
      "gsap",
    ],
    directory: "apps/web/src",
    refused: [
      { rule: restrictedImports, specifier: "react" },
      { rule: restrictedImports, specifier: "node:fs" },
      {
        rule: relativeImports,
        specifier: "../../../packages/rules/src/round.ts",
      },
    ],
  },
  {
    allowed: ["./contract.ts", "@girazo/rules/move", "effect/crypto"],
    directory: "packages/history/src",
    refused: [
      { rule: restrictedImports, specifier: "alchemy" },
      { rule: restrictedImports, specifier: "@alchemy.run/cloudflare" },
      { rule: restrictedImports, specifier: "@cloudflare/workers-types" },
      { rule: restrictedImports, specifier: "node:fs" },
      { rule: restrictedImports, specifier: "@girazo/api/worker" },
      { rule: relativeImports, specifier: "../../../apps/web/src/main.ts" },
    ],
  },
];

const globalsProbe = `export const width = () => document.body.clientWidth;
`;

const hiddenEffectsProbe = `import { Effect } from "effect";

export interface Port {
  readonly write: (value: string) => void;
}

export const load = (): Promise<number> => Effect.runPromise(Effect.succeed(1));

export const counter = () => {
  let count = 0;

  return () => {
    count += 1;

    return count;
  };
};
`;

const hiddenEffects = ["`void`", "`Promise`", "runPromise", "`count`"];

const run = async (command: string, args: readonly string[]) => {
  const child = spawn(`node_modules/.bin/${command}`, args);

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

const oxlint = async (paths: readonly string[]) => {
  const { output } = await run("oxlint", [
    "-c",
    "oxlint.config.ts",
    "--format=unix",
    ...paths,
  ]);

  return String.split(output, "\n");
};

const written: string[] = [];

const write = (path: string, content: string) => {
  written.push(path);
  writeFileSync(path, content);
};

const failures: string[] = [];

try {
  const typeRuns = Array.map(projects, async ({ directory, tsconfig }) => {
    const probe = `${directory}/fence-probe.ts`;

    write(probe, typeProbe);

    const { output, status } = await run("tsrs", ["--noEmit", "-p", tsconfig]);

    if (status === 0 || !output.includes("TS2322")) {
      failures.push(`tsrs did not reject the type error in ${probe}`);
    }
  });

  await Promise.all(typeRuns);

  for (const { directory } of projects) {
    write(`${directory}/fence-probe.ts`, lintProbe);
  }

  const effectLines = await oxlint(
    Array.map(projects, ({ directory }) => `${directory}/fence-probe.ts`)
  );

  for (const { directory } of projects) {
    for (const rule of expectedLintRules) {
      const reported = Array.some(
        effectLines,
        (line) =>
          line.startsWith(`${directory}/fence-probe.ts:`) && line.includes(rule)
      );

      if (!reported) {
        failures.push(`oxlint did not report ${rule} in ${directory}`);
      }
    }
  }

  for (const { allowed, directory, refused } of boundaries) {
    const specifiers = [
      ...Array.map(refused, ({ specifier }) => specifier),
      ...allowed,
    ];

    const imports = Array.map(
      specifiers,
      (specifier, index) => `import * as Module${index} from "${specifier}";\n`
    );

    write(`${directory}/fence-probe.ts`, Array.join(imports, ""));
  }

  const importLines = await oxlint(
    Array.map(boundaries, ({ directory }) => `${directory}/fence-probe.ts`)
  );

  const reports = (directory: string, rule: string, specifier: string) =>
    Array.some(
      importLines,
      (line) =>
        line.startsWith(`${directory}/fence-probe.ts:`) &&
        line.includes(rule) &&
        (line.includes(`'${specifier}'`) || line.includes(`\`${specifier}\``))
    );

  for (const { allowed, directory, refused } of boundaries) {
    for (const { rule, specifier } of refused) {
      if (!reports(directory, rule, specifier)) {
        failures.push(
          `oxlint allowed importing "${specifier}" in ${directory}`
        );
      }
    }

    for (const specifier of allowed) {
      if (
        reports(directory, restrictedImports, specifier) ||
        reports(directory, relativeImports, specifier)
      ) {
        failures.push(`oxlint rejected "${specifier}" in ${directory}`);
      }
    }
  }

  const pure = ["packages/rules/src", "packages/history/src"];

  for (const directory of pure) {
    write(`${directory}/fence-probe.ts`, globalsProbe);
  }

  const globalLines = await oxlint(
    Array.map(pure, (directory) => `${directory}/fence-probe.ts`)
  );

  for (const directory of pure) {
    if (
      !Array.some(
        globalLines,
        (line) =>
          line.startsWith(`${directory}/fence-probe.ts:`) &&
          line.includes("eslint(no-restricted-globals)")
      )
    ) {
      failures.push(`oxlint allowed document in ${directory}`);
    }
  }

  for (const directory of pure) {
    write(`${directory}/fence-probe.ts`, hiddenEffectsProbe);
  }

  const hiddenLines = await oxlint(
    Array.map(pure, (directory) => `${directory}/fence-probe.ts`)
  );

  for (const directory of pure) {
    for (const hidden of hiddenEffects) {
      const reported = Array.some(
        hiddenLines,
        (line) =>
          line.startsWith(`${directory}/fence-probe.ts:`) &&
          line.includes("workspace(pure-code-shows-its-effects)") &&
          line.includes(hidden)
      );

      if (!reported) {
        failures.push(`oxlint allowed a hidden ${hidden} in ${directory}`);
      }
    }
  }
} finally {
  for (const path of written) {
    rmSync(path, { force: true });
  }
}

if (Array.isReadonlyArrayNonEmpty(failures)) {
  process.stderr.write(
    `The fence does not bite:\n- ${Array.join(failures, "\n- ")}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(
    `The fence bites: ${expectedLintRules.length} lint families and a type error in ${projects.length} projects, plus the import boundaries.\n`
  );
}
