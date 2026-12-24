import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLE_CONFIG } from "../core/config.ts";
import { binDir, configPath, courtsideHome, ensureDir } from "../adapters/home.ts";
import { print, say } from "./say.ts";

/** The bundled program that is running now. */
export const programPath = (): string => fileURLToPath(import.meta.url);

const hash = (path: string): string | null => (existsSync(path) ? createHash("sha256").update(readFileSync(path)).digest("hex") : null);

const runsFromBin = (): boolean => existsSync(binDir()) && dirname(programPath()) === realpathSync(binDir());

/** `setup` notes here which plugin it copied, so that the copy can tell when it is outdated. */
const sourceNote = (): string => join(binDir(), "source.txt");

/**
 * The plugin's program. Claude Code keeps every version in a folder of its own
 * (`…/courtside/0.1.0/dist/courtside.mjs`), so the newest one beside the noted one counts.
 */
function pluginProgram(): string | null {
  if (!runsFromBin()) return programPath();
  if (!existsSync(sourceNote())) return null;
  const noted = readFileSync(sourceNote(), "utf8").trim();
  const versions = dirname(dirname(dirname(noted)));
  if (!existsSync(versions)) return null;
  const found = readdirSync(versions)
    .map((v) => join(versions, v, basename(dirname(noted)), basename(noted)))
    .filter((p) => existsSync(p))
    .map((path) => ({ path, at: statSync(path).mtimeMs }));
  return found.sort((a, b) => b.at - a.at)[0]?.path ?? null;
}

/** Null when there is no plugin to compare with. */
export function installedIsCurrent(): boolean | null {
  const plugin = pluginProgram();
  return plugin === null ? null : hash(join(binDir(), "courtside.mjs")) === hash(plugin);
}

const quote = (path: string): string => `'${path.replaceAll("'", `'\\''`)}'`;

/** Agents may run without the PATH that has `node`, so the launcher remembers where it is. */
const launcher = (program: string): string => `#!/bin/sh
node=${quote(process.execPath)}
[ -x "$node" ] || node=node
exec "$node" ${quote(program)} "$@"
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
  if (!runsFromBin()) {
    replaceFile(join(bin, "courtside.mjs"), (t) => copyFileSync(program, t));
    const ui = join(dirname(program), "ui");
    if (existsSync(ui)) {
      // Copy first, so a copy that fails leaves the old one in place.
      const fresh = join(bin, `ui.${process.pid}.tmp`);
      cpSync(ui, fresh, { recursive: true });
      rmSync(join(bin, "ui"), { recursive: true, force: true });
      renameSync(fresh, join(bin, "ui"));
    }
    writeFileSync(sourceNote(), `${program}\n`);
  }
  replaceFile(join(bin, "courtside"), (t) => {
    writeFileSync(t, launcher(join(bin, "courtside.mjs")));
    chmodSync(t, 0o755);
  });
  print(say("cli.setup.installed", { path: join(bin, "courtside") }));
  return 0;
}
