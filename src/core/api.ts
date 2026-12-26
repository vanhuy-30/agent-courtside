/** What the local server and the browser say to each other. */
import type { WorkSource } from "./draft.ts";
import type { Effort, Kind, Launch, Model, Score } from "./history.ts";
import type { NextResult } from "./next.ts";
import type { Clash, SessionInfo } from "./sessions.ts";
import type { Counts, Need, ProjectSummary } from "./summary.ts";
import type { Language, Limits, Message, PullInfo, SourceTask, Task } from "./types.ts";

export interface HeavyJob {
  /** Project code, or the folder name when the job belongs to no configured project. */
  where: string;
  command: string;
  /** When it started running, or when it joined the queue. */
  since: string;
  reason: "running" | "queue" | "memory";
}

export interface RepoProblem {
  projectId: string;
  repo: string;
  error: Message;
  /** The tasks shown for this repo are from then, or null when there are none. */
  dataFrom: string | null;
}

export interface AgentInfo {
  name: string;
  status: string;
  lastActivity: string | null;
}

export interface BoardState {
  kind: "board";
  language: Language;
  /** The last time GitHub answered, or null before the first answer. */
  updatedAt: string | null;
  refreshing: boolean;
  /** Seconds between updates. Longer when the GitHub quota runs low. */
  refreshSeconds: number;
  /** Something that stops every repo, such as no network. Data may be old and writes are off. */
  problem: Message | null;
  repoProblems: RepoProblem[];
  limits: Limits;
  counts: Counts;
  projects: ProjectSummary[];
  tasks: Task[];
  /** Open pull requests without a task, the newest first. */
  pulls: PullInfo[];
  needs: Need[];
  bench: string[];
  next: NextResult;
  memory: { level: string; warnings: Message[] };
  heavy: { capacity: number; running: HeavyJob[]; waiting: HeavyJob[] };
  agents: Record<string, AgentInfo>;
  /** Why there is no news from agent-orchestrator. Everything else still works. */
  agentsProblem: Message | null;
  /** Claude Code sessions on this machine, the most urgent first. */
  sessions: SessionInfo[];
  clashes: Clash[];
  /** May sessions be opened from here? */
  canLaunch: boolean;
  /** Sessions opened from Courtside, the newest first. */
  launches: Launch[];
  history: Score[];
  sources: SourceState[];
  /** Why sessions cannot be followed. Everything else still works. */
  sessionsProblem: Message | null;
}

export interface SourceState {
  id: string;
  name: string;
  /** From the last time it worked. */
  tasks: SourceTask[];
  /** Entries that could not be read. */
  skipped: number;
  problem: Message | null;
  updatedAt: string | null;
}

/** What a person approved. The text is sent back whole, so what runs is what they read. */
export interface LaunchRequest {
  source: WorkSource;
  projectId: string;
  name: string;
  kind: Kind;
  size: "s" | "m";
  risky: boolean;
  model: Model;
  effort: Effort;
  prompt: string;
  /** Go on although a limit is reached. */
  force: boolean;
}
export const PROMPT_LIMIT = 100_000;

/** The answer a hidden tab asks for. It costs no call to GitHub. */
export interface SessionNews {
  /** Null when nobody knows, which is not the same as none. */
  sessions: SessionInfo[] | null;
}

export interface SetupState {
  /** What is missing: the config itself, a config that can be read, or the first project. */
  step: "config" | "fix" | "projects";
  kind: "setup";
  language: Language | null;
  configPath: string;
  /** Null when there is no config yet. */
  error: { detail: Message; reasons: Message[] } | null;
  command: string;
}

export type ServerState = BoardState | SetupState;

export interface ApiFailure {
  error: { detail: Message; reasons: Message[] };
}

export const TOKEN_HEADER = "x-courtside-token";
export const MOVABLE = ["backlog", "ready", "blocked"] as const;
export type Movable = (typeof MOVABLE)[number];
