import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_CONFIG } from "../core/config.ts";
import { binDir, configPath, courtsideHome, ensureDir } from "../adapters/home.ts";
import { print, say } from "./say.ts";

/** The bundled program that is running now. */
export const programPath = (): string => fileURLToPath(import.meta.url);

const hash = (path: string): string | null => (existsSync(path) ? createHash("sha256").update(readFileSync(path)).digest("hex") : null);

export const installedIsCurrent = (): boolean => hash(join(binDir(), "courtside.mjs")) === hash(programPath());

const quote = (path: string): string => `'${path.replaceAll("'", `'\\''`)}'`;

/** Agents may run without the PATH that has `node`, so the launcher remembers where it is. */
const launcher = (): string => `#!/bin/sh
node=${quote(process.execPath)}
[ -x "$node" ] || node=node
exec "$node" "$(dirname "$0")/courtside.mjs" "$@"
`;

function replaceFile(target: string, write: (temporary: string) => void): void {
  const temporary = `${target}.${process.pid}.tmp`;
  write(temporary);
  renameSync(temporary, target);
}

export function setup(): number {
  ensureDir(courtsideHome());
  if (existsSync(configPath())) print(say("cli.setup.kept", { path: configPath() }));
  else {
    writeFileSync(configPath(), SAMPLE_CONFIG, { flag: "wx", mode: 0o600 });
    print(say("cli.setup.created", { path: configPath() }));
  }

  const bin = ensureDir(binDir());
  const program = programPath();
  if (dirname(program) !== bin) {
    replaceFile(join(bin, "courtside.mjs"), (t) => copyFileSync(program, t));
    const ui = join(dirname(program), "ui");
    if (existsSync(ui)) {
      rmSync(join(bin, "ui"), { recursive: true, force: true });
      cpSync(ui, join(bin, "ui"), { recursive: true });
    }
  }
  replaceFile(join(bin, "courtside"), (t) => {
    writeFileSync(t, launcher());
    chmodSync(t, 0o755);
  });
  print(say("cli.setup.installed", { path: join(bin, "courtside") }));
  return 0;
}
