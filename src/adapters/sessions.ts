/**
 * Reads the Claude Code sessions of this machine. It asks Claude Code itself for the list, so it costs
 * no tokens and never touches a conversation. Of a working folder it learns the branch and, where two
 * working trees of a project are in use, the names of changed files.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import { isSessionId, parseSessions, STOP_ERRORS, type Place, type RawSession, type Stop } from "../core/sessions.ts";
import type { Config } from "../core/types.ts";
import { CourtsideError } from "./errors.ts";
import { exec, type ExecOptions, type ExecResult } from "./exec.ts";
import { expandHome, realPath, stopsDir } from "./home.ts";

const TIMEOUT_MS = 10_000;
const PLACE_CACHE_MS = 15_000;

const folders = (path: string): string[] => {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
};

/** The Claude app brings its own copy, in a folder per version. Undocumented, so it is only tried last. */
function insideTheApp(): string | null {
  if (process.platform !== "darwin") return null;
  const root = join(homedir(), "Library", "Application Support", "Claude", "claude-code");
  const newest = folders(root).filter((v) => /^\d+(\.\d+)+$/.test(v)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  for (const version of newest)
    for (const build of folders(join(root, version))) {
      const program = join(root, version, build, "claude.app", "Contents", "MacOS", "claude");
      if (statSync(program, { throwIfNoEntry: false })?.isFile()) return program;
    }
  return null;
}

export interface Listing {
  sessions: RawSession[];
  /** The program that answered. */
  claude: string;
}

/** Runs Claude Code, wherever it is on this machine. */
export async function runClaude(config: Config, args: readonly string[], options: ExecOptions): Promise<{ claude: string; result: ExecResult }> {
  const candidates = config.sessions.command ? [() => expandHome(config.sessions.command as string)] : [() => "claude", insideTheApp];
  for (const candidate of candidates) {
    const claude = candidate();
    if (claude === null) continue;
    const result = await exec(claude, args, options);
    if (!result.missing) return { claude, result };
  }
  throw new CourtsideError("error.claude_missing");
}

export async function listSessions(config: Config): Promise<Listing> {
  const { claude, result } = await runClaude(config, ["agents", "--json"], { timeoutMs: TIMEOUT_MS });
  try {
    if (result.code !== 0) throw new Error(result.stderr.trim().split("\n")[0]);
    return { sessions: parseSessions(JSON.parse(result.stdout)), claude };
  } catch (error) {
    throw new CourtsideError("error.claude_failed", { detail: (error instanceof SyntaxError ? "" : (error as Error).message) || "claude agents --json" });
  }
}

// ---- Where they work ----

/** Takes no lock that an agent could trip over, and starts no helper program. */
const git = (folder: string, args: string[]) => exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-C", folder, ...args], { timeoutMs: TIMEOUT_MS });

const inside = (path: string, folder: string): boolean => `${path}${sep}`.startsWith(`${folder}${sep}`);

function projectOf(path: string, config: Config): string | null {
  const found = config.projects.map((p) => ({ id: p.id, path: realPath(p.path) })).filter((p) => inside(path, p.path));
  return found.sort((a, b) => b.path.length - a.path.length)[0]?.id ?? null;
}

async function placeOf(cwd: string, config: Config): Promise<Place> {
  const folder = realPath(cwd);
  const { stdout } = await git(folder, ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD"]);
  const [top = "", common = "", branch = ""] = stdout.split("\n");
  // A worktree may live anywhere. Its shared git folder leads back to the project.
  const projectId = projectOf(folder, config) ?? (common ? projectOf(dirname(common), config) : null);
  return { projectId, folder: top || folder, branch: branch && branch !== "HEAD" ? branch : null, changed: null };
}

async function changedFiles(folder: string): Promise<string[]> {
  const [status, committed] = await Promise.all([git(folder, ["status", "--porcelain", "-z", "--untracked-files=all"]), git(folder, ["diff", "--name-only", "-z", "origin/HEAD...HEAD"])]);
  const files = committed.code === 0 ? committed.stdout.split("\0") : [];
  const entries = status.stdout.split("\0");
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i] as string;
    files.push(entry.slice(3));
    // A renamed file is followed by its old name.
    if (/^[RC]/.test(entry)) files.push(entries[(i += 1)] ?? "");
  }
  return [...new Set(files.filter(Boolean))].sort();
}

export class Places {
  private cache: { key: string; at: number; places: Promise<Record<string, Place>> } | null = null;

  /** Asking git every few seconds would be a waste, so an answer is used for a while. */
  of(sessions: readonly RawSession[], config: Config): Promise<Record<string, Place>> {
    const cwds = [...new Set(sessions.map((s) => s.cwd).filter((c) => c.startsWith("/")))].sort();
    const key = JSON.stringify([cwds, config.projects.map((p) => [p.id, p.path])]);
    if (this.cache?.key !== key || Date.now() - this.cache.at > PLACE_CACHE_MS) this.cache = { key, at: Date.now(), places: this.load(cwds, config) };
    return this.cache.places;
  }

  private async load(cwds: string[], config: Config): Promise<Record<string, Place>> {
    const places = Object.fromEntries(await Promise.all(cwds.map(async (cwd): Promise<[string, Place]> => [cwd, await placeOf(cwd, config)])));
    const trees = new Map<string, Set<string>>();
    for (const p of Object.values(places)) if (p.projectId) trees.set(p.projectId, (trees.get(p.projectId) ?? new Set()).add(p.folder));
    const shared = [...trees.values()].filter((t) => t.size > 1).flatMap((t) => [...t]);
    const changed = new Map(await Promise.all(shared.map(async (folder): Promise<[string, string[]]> => [folder, await changedFiles(folder)])));
    return Object.fromEntries(Object.entries(places).map(([cwd, p]) => [cwd, { ...p, changed: changed.get(p.folder) ?? null }]));
  }
}

// ---- Notes that the plugin's hook leaves when a session stops because of an error ----

export function noteStop(sessionId: unknown, error: unknown): void {
  // The id becomes a file name.
  if (!isSessionId(sessionId)) return;
  mkdirSync(stopsDir(), { recursive: true });
  const stop: Stop = { error: STOP_ERRORS.find((e) => e === error) ?? "unknown", at: Date.now() };
  writeFileSync(join(stopsDir(), `${sessionId}.json`), JSON.stringify(stop));
}

export function forgetStop(sessionId: string): void {
  if (isSessionId(sessionId)) rmSync(join(stopsDir(), `${sessionId}.json`), { force: true });
}

/** The hook may run while the session still counts as busy. */
const SETTLE_MS = 30_000;
const KEEP_MS = 7 * 86_400_000;

/** Reads the notes and removes those that no longer matter. */
export function readStops(sessions: readonly RawSession[]): Record<string, Stop> {
  const stops: Record<string, Stop> = {};
  for (const file of folders(stopsDir())) {
    const id = file.replace(/\.json$/, "");
    if (!isSessionId(id)) continue;
    const path = join(stopsDir(), file);
    try {
      const { error, at } = JSON.parse(readFileSync(path, "utf8")) as Partial<Stop>;
      if (typeof error !== "string" || typeof at !== "number") continue;
      const worksAgain = sessions.some((s) => s.sessionId === id && s.status === "busy");
      if (Date.now() - at > (worksAgain ? SETTLE_MS : KEEP_MS)) rmSync(path, { force: true });
      else stops[id] = { error, at };
    } catch {
      // Half written, or gone by now. The next look will tell.
    }
  }
  return stops;
}
