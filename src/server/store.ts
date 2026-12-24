/** Keeps the last known board and refreshes it while someone is looking. */
import { realpathSync } from "node:fs";
import { basename, sep } from "node:path";
import type { BoardState, HeavyJob, ServerState } from "../core/api.ts";
import { agentsOf, type AgentSession } from "../core/agents.ts";
import { planNext, type DependencyState } from "../core/next.ts";
import { sameRepo } from "../core/refs.ts";
import { benchOf, closedSince, countsOf, needsOf, projectSummaries } from "../core/summary.ts";
import type { Config, Language, Message, Task } from "../core/types.ts";
import { aoSessions } from "../adapters/ao.ts";
import { CourtsideError, toMessage } from "../adapters/errors.ts";
import { rateLimit } from "../adapters/gh.ts";
import { heavyStatus, memoryStarved } from "../adapters/heavy.ts";
import { configPath, expandHome, loadConfig, readConfigText } from "../adapters/home.ts";
import type { Ticket } from "../adapters/locks.ts";
import { readMemory, type MemoryReading } from "../adapters/memory.ts";
import { loadDependencies, loadProject } from "../adapters/service.ts";
import { syncReviews } from "../adapters/sync.ts";

const NORMAL_SECONDS = 60;
const SLOW_SECONDS = 300;
const LOW_QUOTA = 1000;
/** The UI polls every 5 seconds, so silence for this long means no visible tab. */
const VIEWER_GONE_MS = 15_000;
const MEMORY_CACHE_MS = 5000;
/** These affect every repo the same way, so they are shown once. */
const SHARED_PROBLEMS = new Set(["error.network", "error.gh_auth", "error.gh_missing"]);

interface Loaded {
  tasks: Task[];
  updatedAt: string | null;
  error: Message | null;
}

const EMPTY: Loaded = { tasks: [], updatedAt: null, error: null };

export class Store {
  private config: Config | null = null;
  private configText: string | null = null;
  private configError: CourtsideError | null = null;
  private readonly loaded = new Map<string, Loaded>();
  /** Counts writes per project. A read that began before a write must not bring old data back. */
  private readonly writes = new Map<string, number>();
  private dependencies: Record<string, DependencyState> = {};
  private sessions: AgentSession[] = [];
  private agentsProblem: Message | null = null;
  /** Commits whose AO review is already on GitHub. */
  private readonly settled = new Set<string>();
  private readonly lastWrite = new Map<string, Promise<unknown>>();
  private refreshing: Promise<void> | null = null;
  private lastRefresh = 0;
  private lastViewer = 0;
  private memory: { at: number; reading: Promise<MemoryReading> } | null = null;
  private readonly timer: NodeJS.Timeout;
  private readonly setupCommand: string;

  constructor(setupCommand: string) {
    this.setupCommand = setupCommand;
    this.timer = setInterval(() => this.refreshIfDue(), 2000);
    this.timer.unref();
  }

  close(): void {
    clearInterval(this.timer);
  }

  /** Throws the reason when there is no usable config. */
  requireConfig(): Config {
    this.readConfig();
    if (this.config) return this.config;
    throw this.configError ?? new CourtsideError("error.no_config", { path: configPath() });
  }

  async state(): Promise<ServerState> {
    this.lastViewer = Date.now();
    this.readConfig();
    if (!this.config?.projects.length) return this.setupState();
    this.refreshIfDue();
    return this.boardState(this.config);
  }

  /** Several callers share one refresh. */
  refresh(): Promise<void> {
    this.refreshing ??= this.load().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  /**
   * Runs a write, then reads that project again. Writes to one project take turns: a second one
   * would make the first one's reading outdated, and the card would seem to jump back.
   */
  write(projectId: string, action: () => Promise<unknown>): Promise<void> {
    const turn = (this.lastWrite.get(projectId) ?? Promise.resolve()).then(() => this.writeNow(projectId, action));
    this.lastWrite.set(projectId, turn.catch(() => undefined));
    return turn;
  }

  private async writeNow(projectId: string, action: () => Promise<unknown>): Promise<void> {
    const bump = (): void => void this.writes.set(projectId, (this.writes.get(projectId) ?? 0) + 1);
    bump();
    try {
      await action();
    } finally {
      bump();
      const config = this.config;
      const project = config?.projects.find((p) => p.id === projectId);
      if (config && project) await this.loadOne(config, project);
    }
  }

  // ---- Config ----

  /** Read on every request, so an edited config takes effect without a restart. */
  private readConfig(): void {
    const text = readConfigText();
    if (text === this.configText && (this.config ?? this.configError)) return;
    this.configText = text;
    try {
      this.config = loadConfig();
      this.configError = null;
      this.lastRefresh = 0;
    } catch (error) {
      if (!(error instanceof CourtsideError)) throw error;
      this.config = null;
      this.configError = error;
    }
  }

  private setupState(): ServerState {
    const language = /^\s*"?language"?:\s*["']?(vi|en)\b/m.exec(this.configText ?? "")?.[1] as Language | undefined;
    const missing = this.configText === null;
    const error = this.configError;
    const step = this.config ? "projects" : missing ? "config" : "fix";
    return { kind: "setup", step, language: language ?? null, configPath: configPath(), error: missing || !error ? null : { detail: error.detail, reasons: error.reasons }, command: this.setupCommand };
  }

  // ---- Reading GitHub ----

  private refreshSeconds(): number {
    const rate = rateLimit();
    return rate && rate.remaining < LOW_QUOTA && Date.parse(rate.resetAt) > Date.now() ? SLOW_SECONDS : NORMAL_SECONDS;
  }

  private refreshIfDue(): void {
    const now = Date.now();
    if (!this.config || this.refreshing || now - this.lastViewer > VIEWER_GONE_MS || now - this.lastRefresh < this.refreshSeconds() * 1000) return;
    void this.refresh();
  }

  private async load(): Promise<void> {
    const config = this.config;
    if (!config) return;
    this.lastRefresh = Date.now();
    await Promise.all(config.projects.map((p) => this.loadOne(config, p)));
    const tasks = config.projects.flatMap((p) => this.of(p.id).tasks);
    // Unknown dependencies only hold a suggestion back, so a failure here is not an error.
    this.dependencies = await loadDependencies(tasks).catch(() => ({}));
    await this.loadAgents(config);
  }

  /** AO is optional. Whatever goes wrong here costs only the news about agents. */
  private async loadAgents(config: Config): Promise<void> {
    this.agentsProblem = null;
    if (!config.ao.enabled) {
      this.sessions = [];
      return;
    }
    try {
      this.sessions = await aoSessions();
      const { written, problems } = await syncReviews(config, this.sessions, this.settled);
      this.agentsProblem = problems[0] ?? null;
      const changed = config.projects.filter((p) => written.some((w) => sameRepo(w.repo, p.repo)));
      await Promise.all(changed.map((p) => this.loadOne(config, p)));
    } catch (error) {
      this.sessions = [];
      this.agentsProblem = toMessage(error);
    }
  }

  private of(projectId: string): Loaded {
    return this.loaded.get(projectId) ?? EMPTY;
  }

  private async loadOne(config: Config, project: Config["projects"][number]): Promise<void> {
    const startedAt = this.writes.get(project.id) ?? 0;
    let result: Loaded;
    try {
      result = { tasks: await loadProject(project, config, closedSince(new Date())), updatedAt: new Date().toISOString(), error: null };
    } catch (error) {
      result = { ...this.of(project.id), error: toMessage(error) };
    }
    if ((this.writes.get(project.id) ?? 0) === startedAt) this.loaded.set(project.id, result);
  }

  // ---- Putting it together ----

  private readMemory(minFree: number): Promise<MemoryReading> {
    if (!this.memory || Date.now() - this.memory.at > MEMORY_CACHE_MS) this.memory = { at: Date.now(), reading: readMemory(minFree) };
    return this.memory.reading;
  }

  private async boardState(config: Config): Promise<BoardState> {
    // Wait first. A refresh may end meanwhile, and everything below must describe one moment.
    const memory = await this.readMemory(config.limits.min_free_memory_percent);
    const now = new Date();
    const results = config.projects.map((project) => ({ project, ...this.of(project.id) }));
    const tasks = results.flatMap((r) => r.tasks);
    const failed = results.flatMap((r) => (r.error ? [{ projectId: r.project.id, repo: r.project.repo, error: r.error, dataFrom: r.updatedAt }] : []));
    const first = failed[0]?.error;
    const shared = first && failed.length === results.length && SHARED_PROBLEMS.has(first.code) && failed.every((f) => f.error.code === first.code);

    const agents = agentsOf(this.sessions, tasks);
    const heavy = heavyStatus(config.limits.heavy_jobs);
    return {
      kind: "board",
      language: config.language,
      // Until every repo has answered once, the numbers would be wrong.
      updatedAt: results.every((r) => r.updatedAt ?? r.error) ? (results.map((r) => r.updatedAt).sort((a, b) => (b ?? "").localeCompare(a ?? ""))[0] ?? null) : null,
      refreshing: this.refreshing !== null,
      refreshSeconds: this.refreshSeconds(),
      problem: shared ? first : null,
      repoProblems: shared ? [] : failed,
      limits: config.limits,
      counts: countsOf(tasks, now),
      projects: projectSummaries(tasks, config.projects, now),
      tasks,
      needs: needsOf(tasks, config.limits, now, { memoryWaiting: memoryStarved(heavy), agentInput: agents.needInput }),
      bench: benchOf(tasks, config),
      next: planNext({ tasks, config, dependencies: this.dependencies }),
      memory: { level: memory.level, warnings: memory.warnings },
      heavy: { capacity: heavy.capacity, running: heavy.running.map((t) => describeJob(t, "running", config)), waiting: heavy.waiting.map((t) => describeJob(t, t.reason, config)) },
      agents: agents.byTask,
      agentsProblem: this.agentsProblem,
    };
  }
}

/** A job reports its real folder, while the config may name a link to it. */
function realPath(path: string): string {
  try {
    return realpathSync(expandHome(path));
  } catch {
    return expandHome(path);
  }
}

function describeJob(ticket: Ticket, reason: HeavyJob["reason"], config: Config): HeavyJob {
  const project = config.projects.find((p) => `${ticket.cwd}${sep}`.startsWith(`${realPath(p.path)}${sep}`));
  return { where: project?.code ?? basename(ticket.cwd), command: ticket.command.join(" "), since: reason === "running" ? ticket.stateSince : ticket.createdAt, reason };
}
