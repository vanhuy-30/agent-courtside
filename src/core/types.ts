/** Shared shapes. Everything in src/core is pure: data in, data out. */

export type StatusLabel = "backlog" | "ready" | "doing" | "blocked";
export type TaskStatus = StatusLabel | "review" | "done";
export type Priority = "p0" | "p1" | "p2";
export type Size = "s" | "m" | "l";
export type CiState = "fail" | "pending" | "pass" | "none";
export type ReviewResult = "pass" | "changes" | "none";
export type Zone = "perimeter" | "mid" | "paint" | "rim";

/** A sentence for people, kept as a code so CLI and UI can translate it. */
export interface Message {
  code: string;
  params?: Record<string, string | number>;
}

// ---- Raw data, as the GitHub adapter returns it ----

export interface RawContext {
  kind: "check" | "status";
  /** Identity of the check: reruns share a key, different workflows do not. */
  key: string;
  name: string;
  /** Upper-case GitHub value: a conclusion, a status state, or null while running. */
  result: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface RawCommit {
  oid: string;
  committedAt: string;
  contexts: RawContext[];
}

export interface RawReview {
  state: string;
  author: string;
  trusted: boolean;
  submittedAt: string | null;
  commit: string | null;
}

export interface RawFile {
  path: string;
  additions: number;
  deletions: number;
  /** Upper-case GitHub value, such as ADDED or DELETED. */
  change: string;
}

export interface RawPr {
  id: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: boolean;
  baseRef: string;
  headRef: string;
  headOid: string;
  /** Default branch of the repository the PR belongs to. */
  defaultBranch: string;
  createdAt: string;
  readyAt: string | null;
  updatedAt: string;
  author: string;
  commits: RawCommit[];
  reviews: RawReview[];
  body: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  /** At most the first 100. */
  files: RawFile[];
}

export interface LabelEvent {
  type: "added" | "removed";
  label: string;
  at: string;
}

export interface RawIssue {
  repo: string;
  number: number;
  title: string;
  body: string;
  url: string;
  state: "OPEN" | "CLOSED";
  stateReason: string | null;
  authorAssociation: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  labels: string[];
  labelEvents: LabelEvent[];
  prs: RawPr[];
  /** Set when a merged PR closed the issue. */
  closedBy: { number: number; baseRef: string; defaultBranch: string } | null;
  blockedReason: string | null;
}

// ---- Computed data ----

export type RiskGroup = "secrets" | "auth" | "money" | "data" | "permissions" | "build" | "dependencies";

export interface ReviewPack {
  files: number;
  additions: number;
  deletions: number;
  /** Changed lines without lockfiles and generated files. */
  lines: number;
  /** Files GitHub did not list, so nothing is known about them. */
  unlisted: number;
  /** Files to read first, by the kind of harm a mistake could do. */
  risks: { group: RiskGroup; files: string[] }[];
  /** Null when the task does not say which files it may touch. */
  outOfScope: string[] | null;
  tests: { changed: number; removed: string[]; missing: boolean };
  /** "Verify with" of the task. Mentioned in the pull request does not prove that it passed. */
  commands: { text: string; mentioned: boolean }[];
  doneWhen: string[];
  /** The words of the author. */
  summary: string;
  /** Is a review by a second session worth its tokens? */
  separateReview: boolean;
}

export interface PrInfo {
  number: number;
  repo: string;
  title: string;
  url: string;
  isDraft: boolean;
  baseRef: string;
  headRef: string;
  headOid: string;
  ci: CiState;
  review: ReviewResult;
  fouls: number;
  fouledOut: boolean;
  failingChecks: string[];
  pack: ReviewPack;
}

/** An open pull request that belongs to no task. */
export interface PullInfo {
  projectId: string;
  pr: PrInfo;
  author: string;
  updatedAt: string;
}

export interface Task {
  ref: string;
  projectId: string;
  repo: string;
  number: number;
  title: string;
  body: string;
  url: string;
  status: TaskStatus;
  priority: Priority;
  size: Size | null;
  /** When the task entered its current status. */
  since: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  pr: PrInfo | null;
  running: boolean;
  awaitingReview: boolean;
  zone: Zone | null;
  blockedReason: string | null;
  notOnDefaultBranch: boolean;
  warnings: Message[];
  /** What keeps the task from Ready. Empty when it qualifies. */
  readyProblems: Message[];
  filesInScope: string[];
  dependsOn: string[];
}

/** How much the AI account allows. The user declares it: reading it would need their login. */
export type AiPlan = "small" | "medium" | "large";

export interface Limits {
  active_projects: number;
  running_tasks: number;
  review_queue: number;
  heavy_jobs: number;
  min_free_memory_percent: number;
  fouls_before_stop: number;
  stale_hours: number;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  repo: string;
  path: string;
  stack: "flutter" | "web" | "backend" | "other";
  priority: number;
  active: boolean;
}

export interface Source {
  id: string;
  name: string;
  /** Path of the connector. */
  command: string;
  /** For tasks that name no project. */
  project: string | null;
}

/** A task from another tool. Its text was written by anyone who can use that tool. */
export interface SourceTask {
  sourceId: string;
  id: string;
  title: string;
  body: string;
  /** In the words of the tool. */
  status: string | null;
  url: string | null;
  projectId: string | null;
}

export type Language = "vi" | "en";

export interface Config {
  language: Language;
  limits: Limits;
  projects: Project[];
  ao: { enabled: boolean };
  /** Programs of the person that print tasks from other tools. */
  sources: Source[];
  /** `command` names the Claude Code program when Courtside cannot find it. */
  sessions: { enabled: boolean; command: string | null };
}
