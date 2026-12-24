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
  commits: RawCommit[];
  reviews: RawReview[];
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

export type Language = "vi" | "en";

export interface Config {
  language: Language;
  limits: Limits;
  projects: Project[];
  ao: { enabled: boolean };
}
