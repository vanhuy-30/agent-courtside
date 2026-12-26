/** Keeps the last known board and refreshes it while someone is looking. */
import { basename, sep } from "node:path";
import type { BoardState, HeavyJob, LaunchRequest, ServerState, SourceState } from "../core/api.ts";
import { agentsOf, type AgentSession } from "../core/agents.ts";
import { keyOf } from "../core/draft.ts";
import { followLaunches, scoresOf, type Launch } from "../core/history.ts";
import { planNext, type DependencyState } from "../core/next.ts";
import { sameRepo } from "../core/refs.ts";
import { clashesOf, follow, NOTHING_SEEN, sessionInfos, type Clash, type Place, type RawSession, type SessionInfo, type Stop, type Track } from "../core/sessions.ts";
import { benchOf, closedSince, countsOf, needsOf, projectSummaries } from "../core/summary.ts";
import type { Config, Language, Message, PullInfo, Task } from "../core/types.ts";
import { aoSessions } from "../adapters/ao.ts";
import { CourtsideError, EXIT, toMessage } from "../adapters/errors.ts";
import { rateLimit } from "../adapters/gh.ts";
import { heavyStatus, memoryStarved } from "../adapters/heavy.ts";
import { configPath, loadConfig, readConfigText, realPath } from "../adapters/home.ts";
import { openApproved, readLaunches, saveLaunches } from "../adapters/launch.ts";
import type { Ticket } from "../adapters/locks.ts";
import { readMemory, type MemoryReading } from "../adapters/memory.ts";
import { loadDependencies, loadProject } from "../adapters/service.ts";
import { forgetStop, listSessions, Places, readStops } from "../adapters/sessions.ts";
import { readSource } from "../adapters/sources.ts";
import { syncReviews } from "../adapters/sync.ts";

const NORMAL_SECONDS = 60;
const SLOW_SECONDS = 300;
const LOW_QUOTA = 1000;
/** The UI polls every 5 seconds, so silence for this long means no visible tab. */
const VIEWER_GONE_MS = 15_000;
const MEMORY_CACHE_MS = 5000;
/** Asking takes about 0.1 s of one core: often while someone looks, now and then otherwise. */
const SESSIONS_CACHE_MS = 4000;
const SESSIONS_IDLE_MS = 30_000;
/** Another tool has limits of its own, and people do not add tasks every minute. */
const SOURCES_CACHE_MS = 300_000;
/** The board only needs to know about recent ones. */
const LAUNCHES_SHOWN = 50;
/** These affect every repo the same way, so they are shown once. */
const SHARED_PROBLEMS = new Set(["error.network", "error.gh_auth", "error.gh_missing"]);

interface Loaded {
  tasks: Task[];
  pulls: PullInfo[];
  updatedAt: string | null;
  error: Message | null;
}

const EMPTY: Loaded = { tasks: [], pulls: [], updatedAt: null, error: null };

export class Store {
  private config: Config | null = null;
  private configText: string | null = null;
  private configError: CourtsideError | null = null;
  private readonly loaded = new Map<string, Loaded>();
  /** Counts writes per project. A read that began before a write must not bring old data back. */
  private readonly writes = new Map<string, number>();
  private dependencies: Record<string, DependencyState> = {};
  private aoSessions: AgentSession[] = [];
  private agentsProblem: Message | null = null;
  /** Commits whose AO review is already on GitHub. */
  private readonly settled = new Set<string>();
  private readonly lastWrite = new Map<string, Promise<unknown>>();
  private refreshing: Promise<void> | null = null;
  private lastRefresh = 0;
  private lastViewer = 0;
  private memory: { at: number; reading: Promise<MemoryReading> } | null = null;
  private looking: Promise<void> | null = null;
  private lastLook = 0;
  private readonly places = new Places();
  private track: Track = NOTHING_SEEN;
  private live: { sessions: RawSession[]; places: Record<string, Place>; stops: Record<string, Stop>; claude: string } | null = null;
  private sessionsProblem: Message | null = null;
  private launches: readonly Launch[] = [];
  /** Work whose session is being opened right now. */
  private readonly opening = new Set<string>();
  private sources: SourceState[] = [];
  private asking: Promise<void> | null = null;
  private lastAsk = 0;
  private readonly timer: NodeJS.Timeout;
  private readonly setupCommand: string;

  constructor(setupCommand: string) {
    this.setupCommand = setupCommand;
    this.timer = setInterval(() => {
      this.refreshIfDue();
      // Goes on without a viewer, so a session that vanishes meanwhile is still noticed.
      if (this.config) void this.look(this.config, SESSIONS_IDLE_MS);
    }, 2000);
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

  /** On request also asks the other tools again. */
  refreshAll(): Promise<void> {
    this.lastAsk = 0;
    if (this.config) void this.askSources(this.config);
    return this.refresh();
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

  // ---- Sessions ----

  /** Just the sessions, for a tab in the background. Does not count as someone looking at the board. */
  async sessionNews(): Promise<SessionInfo[] | null> {
    this.readConfig();
    if (!this.config) return null;
    await this.look(this.config, SESSIONS_CACHE_MS);
    return this.sessionsProblem ? null : this.sessionsOf(this.config.projects.flatMap((p) => this.of(p.id).tasks));
  }

  /** The person has seen that a session stopped or vanished. */
  dismissSession(key: string): void {
    this.track = { ...this.track, lost: Object.fromEntries(Object.entries(this.track.lost).filter(([k]) => k !== key)) };
    forgetStop(key);
    if (this.live) this.live = { ...this.live, stops: Object.fromEntries(Object.entries(this.live.stops).filter(([k]) => k !== key)) };
  }

  /** Never throws. Several callers share one look. */
  private look(config: Config, maxAgeMs: number): Promise<void> {
    if (this.looking) return this.looking;
    if (Date.now() - this.lastLook < maxAgeMs) return Promise.resolve();
    this.looking = this.lookNow(config).finally(() => {
      this.lastLook = Date.now();
      this.looking = null;
    });
    return this.looking;
  }

  private async lookNow(config: Config): Promise<void> {
    if (!config.sessions.enabled) {
      this.track = NOTHING_SEEN;
      this.live = null;
      this.sessionsProblem = null;
      return;
    }
    try {
      const { sessions, claude } = await listSessions(config);
      const places = await this.places.of(sessions, config);
      this.track = follow(this.track, sessions, Date.now());
      // A session that vanished keeps the place it had.
      this.live = { sessions, places: { ...this.live?.places, ...places }, stops: readStops(sessions), claude };
      this.sessionsProblem = null;
    } catch (error) {
      this.sessionsProblem = toMessage(error);
    }
  }

  private sessionsOf(tasks: readonly Task[]): SessionInfo[] {
    if (!this.live || this.sessionsProblem) return [];
    return sessionInfos({ track: this.track, places: this.live.places, tasks, stops: this.live.stops, claude: this.live.claude, now: Date.now() });
  }

  private clashes(): Clash[] {
    return this.live && !this.sessionsProblem ? clashesOf(this.live.sessions, this.live.places) : [];
  }

  // ---- Opening sessions ----

  /** Opens the session that a person approved. */
  async launch(config: Config, request: LaunchRequest): Promise<void> {
    const key = `${request.projectId} ${keyOf(request.source) ?? request.prompt}`;
    if (this.opening.has(key)) throw new CourtsideError("error.launching", {}, EXIT.notEligible);
    this.opening.add(key);
    const open = async (): Promise<void> => {
      const launch = await openApproved(config, request);
      this.launches = [...readLaunches(), launch];
      saveLaunches(this.launches);
    };
    try {
      await (request.source.kind === "task" ? this.write(request.projectId, open) : open());
    } finally {
      this.opening.delete(key);
    }
    await this.look(config, 0);
  }

  /** Notes how earlier sessions turned out. */
  private followLaunches(tasks: readonly Task[]): void {
    const before = readLaunches();
    this.launches = followLaunches(before, tasks);
    if (this.launches !== before) saveLaunches(this.launches);
  }

  // ---- Other tools ----

  /** Never throws. A connector that fails keeps the tasks it had. */
  private askSources(config: Config): Promise<void> {
    if (this.asking || Date.now() - this.lastAsk < SOURCES_CACHE_MS) return this.asking ?? Promise.resolve();
    this.lastAsk = Date.now();
    this.asking = Promise.all(
      config.sources.map(async (source): Promise<SourceState> => {
        const before = this.sources.find((s) => s.id === source.id);
        const name = source.name;
        try {
          return { id: source.id, name, ...(await readSource(source, config)), problem: null, updatedAt: new Date().toISOString() };
        } catch (error) {
          return { id: source.id, tasks: before?.tasks ?? [], skipped: before?.skipped ?? 0, updatedAt: before?.updatedAt ?? null, name, problem: toMessage(error) };
        }
      }),
    ).then((sources) => {
      this.sources = sources;
      this.asking = null;
    });
    return this.asking;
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
      this.lastAsk = 0;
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
    this.followLaunches(tasks);
    // Unknown dependencies only hold a suggestion back, so a failure here is not an error.
    this.dependencies = await loadDependencies(tasks).catch(() => ({}));
    await this.loadAgents(config);
  }

  /** AO is optional. Whatever goes wrong here costs only the news about agents. */
  private async loadAgents(config: Config): Promise<void> {
    this.agentsProblem = null;
    if (!config.ao.enabled) {
      this.aoSessions = [];
      return;
    }
    try {
      this.aoSessions = await aoSessions();
      const { written, problems } = await syncReviews(config, this.aoSessions, this.settled);
      this.agentsProblem = problems[0] ?? null;
      const changed = config.projects.filter((p) => written.some((w) => sameRepo(w.repo, p.repo)));
      await Promise.all(changed.map((p) => this.loadOne(config, p)));
    } catch (error) {
      this.aoSessions = [];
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
      result = { ...(await loadProject(project, config, closedSince(new Date()))), updatedAt: new Date().toISOString(), error: null };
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
    // Sessions arrive with the next answer: this one must not wait for another program.
    void this.look(config, SESSIONS_CACHE_MS);
    void this.askSources(config);
    const memory = await this.readMemory(config.limits.min_free_memory_percent);
    const now = new Date();
    const results = config.projects.map((project) => ({ project, ...this.of(project.id) }));
    const tasks = results.flatMap((r) => r.tasks);
    const failed = results.flatMap((r) => (r.error ? [{ projectId: r.project.id, repo: r.project.repo, error: r.error, dataFrom: r.updatedAt }] : []));
    const first = failed[0]?.error;
    const shared = first && failed.length === results.length && SHARED_PROBLEMS.has(first.code) && failed.every((f) => f.error.code === first.code);

    const agents = agentsOf(this.aoSessions, tasks);
    const sessions = this.sessionsOf(tasks);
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
      pulls: results.flatMap((r) => r.pulls).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      needs: needsOf(tasks, config.limits, now, { memoryWaiting: memoryStarved(heavy), agentInput: agents.needInput, sessions }),
      bench: benchOf(tasks, config),
      next: planNext({ tasks, config, dependencies: this.dependencies }),
      memory: { level: memory.level, warnings: memory.warnings },
      heavy: { capacity: heavy.capacity, running: heavy.running.map((t) => describeJob(t, "running", config)), waiting: heavy.waiting.map((t) => describeJob(t, t.reason, config)) },
      agents: agents.byTask,
      agentsProblem: this.agentsProblem,
      sessions,
      clashes: this.clashes(),
      canLaunch: config.sessions.enabled,
      launches: this.launches.slice(-LAUNCHES_SHOWN).reverse(),
      history: scoresOf(this.launches),
      sources: config.sources.map((s) => this.sources.find((known) => known.id === s.id) ?? { id: s.id, name: s.name, tasks: [], skipped: 0, problem: null, updatedAt: null }),
      sessionsProblem: this.sessionsProblem,
    };
  }
}

function describeJob(ticket: Ticket, reason: HeavyJob["reason"], config: Config): HeavyJob {
  const project = config.projects.find((p) => `${ticket.cwd}${sep}`.startsWith(`${realPath(p.path)}${sep}`));
  return { where: project?.code ?? basename(ticket.cwd), command: ticket.command.join(" "), since: reason === "running" ? ticket.stateSince : ticket.createdAt, reason };
}
