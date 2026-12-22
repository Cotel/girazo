import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";

// Bun no enlaza las skills que traen los paquetes (pnpm sí): se enlazan aquí.
const packages = ["traits", "ultracite"];

const skillDirectories = [".agents/skills", ".claude/skills"];

for (const name of packages) {
  const source = `node_modules/${name}/skills/${name}`;

  if (!existsSync(`${source}/SKILL.md`)) {
    throw new Error(`${source} no trae SKILL.md: revisa la versión de ${name}`);
  }

  for (const directory of skillDirectories) {
    const link = `${directory}/${name}`;

    mkdirSync(directory, { recursive: true });
    rmSync(link, { force: true, recursive: true });
    symlinkSync(`../../${source}`, link);
  }
}
