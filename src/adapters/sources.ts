/** Runs a connector: a program of the person that prints tasks from another tool. Its keys stay with it. */
import { accessSync, constants } from "node:fs";
import { parseSourceTasks } from "../core/sources.ts";
import type { Config, Source, SourceTask } from "../core/types.ts";
import { CourtsideError } from "./errors.ts";
import { exec } from "./exec.ts";
import { expandHome } from "./home.ts";

const TIMEOUT_MS = 30_000;

export async function readSource(source: Source, config: Config): Promise<{ tasks: SourceTask[]; skipped: number }> {
  const path = expandHome(source.command);
  try {
    accessSync(path, constants.X_OK);
  } catch {
    throw new CourtsideError("error.source_missing", { name: source.name, path });
  }
  const { code, stdout, stderr, timedOut } = await exec(path, [], { timeoutMs: TIMEOUT_MS });
  if (timedOut) throw new CourtsideError("error.source_slow", { name: source.name, seconds: TIMEOUT_MS / 1000 });
  if (code !== 0) throw new CourtsideError("error.source_failed", { name: source.name, detail: stderr.trim().split("\n").at(-1) || `exit ${code ?? "?"}` });
  try {
    return parseSourceTasks(JSON.parse(stdout), source, config.projects);
  } catch {
    throw new CourtsideError("error.source_format", { name: source.name });
  }
}
