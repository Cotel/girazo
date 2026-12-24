import { defineRule, eslintCompatPlugin } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";
import { Array, Option, String } from "effect";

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

type Callable =
  | ESTree.ArrowFunctionExpression
  | ESTree.Function
  | ESTree.TSFunctionType
  | ESTree.TSMethodSignature;

// What a function gives back when it changes something out of its sight.
const hiddenOf = ({ returnType }: Callable) => {
  const type = returnType?.typeAnnotation;

  if (type?.type === "TSVoidKeyword") {
    return "void";
  }

  return type?.type === "TSTypeReference" &&
    type.typeName.type === "Identifier" &&
    type.typeName.name === "Promise"
    ? "Promise"
    : undefined;
};

/**
 * In pure code a side effect is an `Effect`: one that returns `void` or a
 * `Promise`, runs by itself or hides in a shared `let` cannot be seen in types.
 */
const pureCodeShowsItsEffectsRule = defineRule({
  createOnce(context) {
    // The `let` names of each function being read, from the outside in.
    let scopes: Set<string>[] = [];

    const enter = () => {
      scopes.push(new Set());
    };

    const leave = () => {
      scopes.pop();
    };

    const checkReturn = (node: Callable) => {
      const hidden = hiddenOf(node);

      if (hidden !== undefined) {
        context.report({ data: { hidden }, messageId: "hidden", node });
      }
    };

    const checkWrite = (target: ESTree.Node) => {
      if (target.type !== "Identifier") {
        return;
      }

      const { name } = target;

      const maybeOwner = Array.findLastIndex(scopes, (names) =>
        names.has(name)
      );

      if (Option.exists(maybeOwner, (owner) => owner < scopes.length - 1)) {
        context.report({ data: { name }, messageId: "shared", node: target });
      }
    };

    const enterFunction = (
      node: ESTree.ArrowFunctionExpression | ESTree.Function
    ) => {
      checkReturn(node);
      enter();
    };

    return {
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": leave,
      AssignmentExpression(node) {
        checkWrite(node.left);
      },
      before() {
        scopes = [new Set()];
      },
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": leave,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": leave,
      MemberExpression(node) {
        if (
          node.object.type === "Identifier" &&
          node.object.name === "Effect" &&
          node.property.type === "Identifier" &&
          node.property.name.startsWith("run")
        ) {
          context.report({
            data: { name: node.property.name },
            messageId: "runs",
            node,
          });
        }
      },
      TSFunctionType: checkReturn,
      TSMethodSignature: checkReturn,
      UpdateExpression(node) {
        checkWrite(node.argument);
      },
      VariableDeclarator(node) {
        if (
          node.parent.type === "VariableDeclaration" &&
          node.parent.kind === "let" &&
          node.id.type === "Identifier"
        ) {
          scopes.at(-1)?.add(node.id.name);
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "In packages/, a side effect is an Effect: no void or Promise results, no Effect.run*, no `let` shared between functions.",
    },
    messages: {
      hidden:
        "This returns `{{hidden}}`, so its side effect does not show in its type. Fix: return an `Effect`, or use the service Effect already has for it (`KeyValueStore`, `HttpClient`, `FileSystem`…).",
      runs: "`Effect.{{name}}` runs here, out of the caller's hands. Fix: return the Effect; only apps/ run them.",
      shared:
        "`{{name}}` is shared between functions and changes. Fix: keep it in a `Ref` or a `SynchronizedRef`.",
    },
    type: "problem",
  },
});

/** Rules about this repository's own workspace layout. */
const workspacePlugin = eslintCompatPlugin({
  meta: { name: "workspace" },
  rules: {
    "pure-code-shows-its-effects": pureCodeShowsItsEffectsRule,
    "relative-imports-stay-inside": relativeImportsStayInsideRule,
  },
});

export default workspacePlugin;
