import { readFileSync } from "node:fs";

import { Option, Schema } from "effect";

const HookPayload = Schema.fromJsonString(
  Schema.Struct({ tool_input: Schema.Struct({ command: Schema.String }) })
);

const skipsHooks =
  /\bgit\b[^\n;&|]*\s(?:commit|push|merge|rebase)\b[^\n;&|]*\s(?:--no-verify|-n)\b/u;

const command = Schema.decodeOption(HookPayload)(readFileSync(0, "utf-8")).pipe(
  Option.map((payload) => payload.tool_input.command),
  Option.getOrElse(() => "")
);

if (skipsHooks.test(command) || /\bHUSKY=0\b/u.test(command)) {
  process.stdout.write(
    `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Skipping git hooks is blocked in this repository. Fix the reported check instead.",
      },
    })}\n`
  );
}
