import { scopesOverlap } from "./globs.ts";
import { refKey, sameRepo } from "./refs.ts";
import { hasFouledOut } from "./task.ts";
import type { Config, Message, Task } from "./types.ts";

export type DependencyState = "done" | "not_on_default_branch" | "open" | "unknown";

export interface NextInput {
  tasks: readonly Task[];
  config: Pick<Config, "limits" | "projects">;
  /** Keyed by `refKey`, for dependencies that are not among `tasks`. */
  dependencies: Readonly<Record<string, DependencyState>>;
}

export interface NextResult {
  handleFirst: { ref: string | null; reason: Message }[];
  run: { ref: string; title: string }[];
  /** Why the list is empty although tasks are ready. */
  hold: Message | null;
  skipped: { ref: string; title: string; reasons: Message[] }[];
}

export const taskKey = (t: Pick<Task, "repo" | "number">): string => refKey(t.repo, t.number);

const keyOf = (ref: string): string => ref.toLowerCase();
const PRIORITY = { p0: 0, p1: 1, p2: 2 } as const;
const SIZE = { s: 0, m: 1, l: 2 } as const;

/** Task priority, project priority, small first, oldest first. */
export function readyOrder(config: Pick<Config, "projects">): (a: Task, b: Task) => number {
  const rank = (t: Task): number => config.projects.find((p) => p.id === t.projectId)?.priority ?? Infinity;
  const size = (t: Task): number => (t.size ? SIZE[t.size] : 3);
  return (a, b) =>
    PRIORITY[a.priority] - PRIORITY[b.priority] ||
    // Equal ranks give 0, including Infinity - Infinity = NaN.
    rank(a) - rank(b) ||
    size(a) - size(b) ||
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    a.number - b.number;
}

export function runningProjects(tasks: readonly Task[]): Set<string> {
  return new Set(tasks.filter((t) => t.running).map((t) => t.projectId));
}

/** Reasons a task may not start now, given what is already running. */
export function capacityProblems(task: Task, running: readonly Task[], limits: Config["limits"]): Message[] {
  const problems: Message[] = [];
  if (running.length >= limits.running_tasks) problems.push({ code: "next.running_full", params: { count: running.length, limit: limits.running_tasks } });
  const projects = new Set(running.map((t) => t.projectId));
  if (!projects.has(task.projectId) && projects.size >= limits.active_projects)
    problems.push({ code: "next.projects_full", params: { count: projects.size, limit: limits.active_projects } });
  return problems;
}

export function dependencyState(task: Task | undefined, fallback: DependencyState | undefined): DependencyState {
  if (!task) return fallback ?? "unknown";
  if (task.status !== "done") return "open";
  return task.notOnDefaultBranch ? "not_on_default_branch" : "done";
}

export function planNext({ tasks, config, dependencies }: NextInput): NextResult {
  const { limits } = config;
  const waiting = tasks.filter((t) => t.awaitingReview);
  const reviewFull = waiting.length >= limits.review_queue;
  const byAge = (a: Task, b: Task): number => Date.parse(a.since) - Date.parse(b.since);

  const handleFirst: NextResult["handleFirst"] = [
    ...tasks.filter((t) => t.status === "blocked").sort(byAge).map((t) => ({ ref: t.ref, reason: t.blockedReason ? { code: "next.blocked", params: { reason: t.blockedReason } } : { code: "next.blocked_no_reason" } })),
    ...(reviewFull ? [{ ref: null, reason: { code: "next.review_full", params: { count: waiting.length, limit: limits.review_queue } } }] : []),
    ...tasks.filter(hasFouledOut).sort(byAge).map((t) => ({ ref: t.ref, reason: { code: "next.fouls", params: { count: t.pr?.fouls ?? 0 } } })),
  ];

  const known = new Map(tasks.map((t) => [taskKey(t), t]));
  const running = tasks.filter((t) => t.running);
  const run: NextResult["run"] = [];
  const skipped: NextResult["skipped"] = [];

  for (const task of tasks.filter((t) => t.status === "ready").sort(readyOrder(config))) {
    const reasons: Message[] = reviewFull ? [{ code: "next.review_full", params: { count: waiting.length, limit: limits.review_queue } }] : [];
    // The label can be set by hand on GitHub, so the Ready rules are checked again here.
    reasons.push(...task.readyProblems);
    if (!config.projects.find((p) => p.id === task.projectId)?.active) reasons.push({ code: "next.project_inactive" });
    reasons.push(...capacityProblems(task, running, limits));
    for (const ref of task.dependsOn) {
      const state = dependencyState(known.get(keyOf(ref)), dependencies[keyOf(ref)]);
      if (state !== "done") reasons.push({ code: `next.depends_${state}`, params: { ref } });
    }
    for (const other of running)
      if (sameRepo(other.repo, task.repo) && scopesOverlap(task.filesInScope, other.filesInScope)) reasons.push({ code: "next.overlap", params: { ref: other.ref } });

    if (reasons.length > 0) skipped.push({ ref: task.ref, title: task.title, reasons });
    else {
      run.push({ ref: task.ref, title: task.title });
      // Later suggestions must still fit after this one starts.
      running.push(task);
    }
  }
  const hold = reviewFull && skipped.length > 0 ? { code: "next.review_full", params: { count: waiting.length, limit: limits.review_queue } } : null;
  return { handleFirst, run, hold, skipped };
}
