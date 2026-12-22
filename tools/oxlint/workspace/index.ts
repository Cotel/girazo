import { defineRule, eslintCompatPlugin } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";
import { String } from "effect";

// A workspace package from the repository root: `packages/<name>/` or
// `apps/<name>/`.
const packageRoot = /^(?:packages|apps)\/[^/]+\//u;

const isRelative = (specifier: string) =>
  specifier === "." ||
  specifier === ".." ||
  specifier.startsWith("./") ||
  specifier.startsWith("../");

// Where a relative specifier lands, as a path from the repository root. URL
// resolution folds every `.` and `..` and drops a `?raw` suffix.
const resolveFrom = (file: string, specifier: string) =>
  decodeURI(new URL(specifier, `file:///${encodeURI(file)}`).pathname).slice(1);

type Escape = "entersPackage" | "leavesSource";

// A relative import is how a file reaches its own package. `src/` reaches only
// `src/`, so what a package exports cannot depend on its tests or on anything
// outside it. Tests and scripts may also read files that belong to no package
// (`docs/research/`), but never another package's.
const escapeOf = (file: string, specifier: string): Escape | undefined => {
  const own = packageRoot.exec(file)?.[0];

  if (own === undefined || !isRelative(specifier)) {
    return undefined;
  }

  const target = resolveFrom(file, specifier);
  const source = `${own}src/`;

  if (file.startsWith(source) && !target.startsWith(source)) {
    return "leavesSource";
  }

  return !target.startsWith(own) && packageRoot.test(target)
    ? "entersPackage"
    : undefined;
};

/** Keep relative imports inside the workspace package they are written in. */
const relativeImportsStayInsideRule = defineRule({
  createOnce(context) {
    const check = (source: ESTree.Node | null) => {
      const root = `${context.cwd}/`;

      if (
        source?.type !== "Literal" ||
        !String.isString(source.value) ||
        !context.filename.startsWith(root)
      ) {
        return;
      }

      const messageId = escapeOf(
        context.filename.slice(root.length),
        source.value
      );

      if (messageId !== undefined) {
        context.report({
          data: { specifier: source.value },
          messageId,
          node: source,
        });
      }
    };

    return {
      ExportAllDeclaration(node) {
        check(node.source);
      },
      ExportNamedDeclaration(node) {
        check(node.source);
      },
      ImportDeclaration(node) {
        check(node.source);
      },
      ImportExpression(node) {
        check(node.source);
      },
      TSImportType(node) {
        check(node.source);
      },
    };
  },
  meta: {
    docs: {
      description:
        "Disallow relative imports that leave a package's src/ or reach into another workspace package.",
    },
    messages: {
      entersPackage:
        "`{{specifier}}` reaches into another workspace package by a relative path. Fix: import it by its package name (`@girazo/<package>/<file>`) and declare the dependency in this package's package.json.",
      leavesSource:
        "`{{specifier}}` leaves this package's `src/`. Fix: import another package by its name (`@girazo/<package>/<file>`), or move the code this file needs into `src/`.",
    },
    type: "problem",
  },
});

/** Rules about this repository's own workspace layout. */
const workspacePlugin = eslintCompatPlugin({
  meta: { name: "workspace" },
  rules: {
    "relative-imports-stay-inside": relativeImportsStayInsideRule,
  },
});

export default workspacePlugin;
