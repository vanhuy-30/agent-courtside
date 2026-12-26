/** Opens a background session of Claude Code with the text a person approved, and remembers how it went. */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import type { LaunchRequest } from "../core/api.ts";
import { keyOf } from "../core/draft.ts";
import type { Launch } from "../core/history.ts";
import { atWork } from "../core/sessions.ts";
import type { Config } from "../core/types.ts";
import { CourtsideError, EXIT } from "./errors.ts";
import { courtsideHome, ensureDir, expandHome, isDirectory, launchesPath } from "./home.ts";
import { checkTask, moveTask, projectById, resolveRef } from "./service.ts";
import { listSessions, runClaude } from "./sessions.ts";

/** Starting takes a second or two, and longer when Claude Code has to start its service first. */
const TIMEOUT_MS = 60_000;
const KEEP = 500;

/** Returns the short id. Never passes a permission mode: that choice belongs to the person's own settings. */
async function openSession(config: Config, folder: string, { name, model, effort, prompt }: LaunchRequest): Promise<string | null> {
  const choice = [...(model === "default" ? [] : [`--model=${model}`]), ...(effort === "default" ? [] : [`--effort=${effort}`])];
  const { claude, result } = await runClaude(config, ["--bg", `--name=${name}`, ...choice, "--", prompt], { cwd: folder, timeoutMs: TIMEOUT_MS });
  if (result.timedOut) throw new CourtsideError("error.launch_unsure");
  if (result.code === 0) return /^backgrounded\W+([A-Za-z0-9][\w-]{3,63})\b/m.exec(result.stdout)?.[1] ?? null;
  const said = (result.stderr.trim() || result.stdout.trim()).split("\n").at(-1) ?? "";
  if (/not trusted/i.test(said)) throw new CourtsideError("error.not_trusted", { path: folder, claude });
  throw new CourtsideError("error.launch_failed", { detail: said || `exit ${result.code ?? "?"}` });
}

export async function openApproved(config: Config, request: LaunchRequest): Promise<Launch> {
  const { source, projectId, force, kind, size, risky, model, effort } = request;
  if (!config.sessions.enabled) throw new CourtsideError("error.sessions_off", {}, EXIT.notEligible);
  const project = projectById(config, projectId);
  if (source.kind === "task" || source.kind === "pull") {
    if (resolveRef(config, source.ref).project.id !== projectId) throw new CourtsideError("error.bad_ref", { ref: source.ref }, EXIT.usage);
  }
  const folder = expandHome(project.path);
  if (!isDirectory(folder)) throw new CourtsideError("error.no_folder", { path: folder }, EXIT.notEligible);
  if (!force) {
    const count = atWork((await listSessions(config)).sessions);
    const limit = config.limits.running_tasks;
    if (count >= limit) throw new CourtsideError("error.over_limit", { count, limit }, EXIT.notEligible);
  }

  const session = source.kind === "task" ? await openForTask(config, folder, source.ref, request) : await openSession(config, folder, request);
  return { at: new Date().toISOString(), projectId, key: keyOf(source), session, kind, size, risky, model, effort, fouls: null, done: false };
}

/** The task moves first. Otherwise a refused move would leave a session without a place. */
async function openForTask(config: Config, folder: string, ref: string, request: LaunchRequest): Promise<string | null> {
  // `force` lifts limits, but never the rules about what a task must say and who wrote it.
  const { problems } = await checkTask(config, ref);
  if (problems.length > 0) throw new CourtsideError("error.not_ready", { ref }, EXIT.notEligible, problems);
  const { from } = await moveTask(config, ref, "doing", { force: request.force });
  try {
    return await openSession(config, folder, request);
  } catch (error) {
    const mayRun = error instanceof CourtsideError && error.detail.code === "error.launch_unsure";
    if (!mayRun && from && from !== "doing") await moveTask(config, ref, from, { force: true, reason: from === "blocked" ? "The session did not start." : undefined });
    throw error;
  }
}

// ---- What was opened ----

const isLaunch = (value: unknown): value is Launch => typeof value === "object" && value !== null && ["at", "projectId", "kind", "size", "model", "effort"].every((k) => typeof (value as Record<string, unknown>)[k] === "string");

/** Only used for hints, so a file that cannot be read counts as empty. */
export function readLaunches(): readonly Launch[] {
  try {
    const value: unknown = JSON.parse(readFileSync(launchesPath(), "utf8"));
    return Array.isArray(value) ? value.filter(isLaunch) : [];
  } catch {
    return [];
  }
}

export function saveLaunches(launches: readonly Launch[]): void {
  ensureDir(courtsideHome());
  const temporary = `${launchesPath()}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(launches.slice(-KEEP)), { mode: 0o600 });
  renameSync(temporary, launchesPath());
}
