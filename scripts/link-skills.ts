import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";

// Unlike pnpm, Bun does not link the skills that packages ship.
const packages = ["traits", "ultracite"];

const skillDirectories = [".agents/skills", ".claude/skills"];

for (const name of packages) {
  const source = `node_modules/${name}/skills/${name}`;

  if (!existsSync(`${source}/SKILL.md`)) {
    throw new Error(`${source} has no SKILL.md: check the version of ${name}`);
  }

  for (const directory of skillDirectories) {
    const link = `${directory}/${name}`;

    mkdirSync(directory, { recursive: true });
    rmSync(link, { force: true, recursive: true });
    symlinkSync(`../../${source}`, link);
  }
}
