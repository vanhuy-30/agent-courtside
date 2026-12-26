import { mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { availableParallelism, homedir, totalmem } from "node:os";
import { join } from "node:path";
import { parseConfig } from "../core/config.ts";
import type { Machine } from "../core/limits.ts";
import type { Config } from "../core/types.ts";
import { CourtsideError } from "./errors.ts";

export const courtsideHome = (): string => process.env["COURTSIDE_HOME"] || join(homedir(), ".courtside");
export const configPath = (): string => join(courtsideHome(), "config.yaml");
export const locksDir = (): string => join(courtsideHome(), "locks");
export const stopsDir = (): string => join(courtsideHome(), "stops");
export const launchesPath = (): string => join(courtsideHome(), "launches.json");
export const binDir = (): string => join(courtsideHome(), "bin");

/** All that is read about the hardware. It stays on this machine and is not written anywhere. */
export const thisMachine = (): Machine => ({ memoryGb: totalmem() / 1024 ** 3, cores: availableParallelism() });

export const expandHome = (path: string): string => (path.startsWith("~/") ? join(homedir(), path.slice(2)) : path);

/** Programs report their real folder, while the config may name a link to it. */
export function realPath(path: string): string {
  try {
    return realpathSync(expandHome(path));
  } catch {
    return expandHome(path);
  }
}

export function ensureDir(path: string): string {
  mkdirSync(path, { recursive: true });
  return path;
}

export const isDirectory = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

export function readConfigText(): string | null {
  try {
    return readFileSync(configPath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function loadConfig(): Config {
  const text = readConfigText();
  if (text === null) throw new CourtsideError("error.no_config", { path: configPath() });
  const result = parseConfig(text, thisMachine());
  if (!result.ok) {
    throw new CourtsideError("error.bad_config", { path: configPath() }, 1, result.problems.map((p) => ({ code: p.code, params: { ...p.params, line: p.line } })));
  }
  return result.config;
}
