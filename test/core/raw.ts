import type { Config, RawCommit, RawContext, RawIssue, RawPr, Task } from "../../src/core/types.ts";
import { buildTask } from "../../src/core/task.ts";
import { body } from "../fixtures/world.ts";

export const T0 = "2026-12-01T00:00:00Z";
/** T0 plus some hours. */
export const at = (hours: number): string => new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

export const check = (result: string | null, name = "test", startedAt: string | null = at(1)): RawContext => ({ kind: "check", key: `check/ci/${name}`, name, result, startedAt, completedAt: result ? startedAt : null });
export const reviewStatus = (result: string, when = at(2)): RawContext => ({ kind: "status", key: "status/courtside/review", name: "courtside/review", result, startedAt: when, completedAt: when });
export const commit = (oid: string, contexts: RawContext[] = [], committedAt = at(1)): RawCommit => ({ oid, committedAt, contexts });

export function rawPr(overrides: Partial<RawPr> = {}): RawPr {
  const commits = overrides.commits ?? [commit("a1")];
  return { id: "pr", repo: "acme/shop-app", number: 100, title: "PR", url: "https://github.com/acme/shop-app/pull/100", state: "OPEN", isDraft: false, baseRef: "main", headRef: "work", headOid: commits.at(-1)?.oid ?? "a1", defaultBranch: "main", createdAt: T0, readyAt: null, reviews: [], body: "", author: "ann", updatedAt: T0, additions: 0, deletions: 0, changedFiles: 0, files: [], ...overrides, commits };
}

export function rawIssue(overrides: Partial<RawIssue> = {}): RawIssue {
  return { repo: "acme/shop-app", number: 1, title: "Task", body: body("src/**"), url: "https://github.com/acme/shop-app/issues/1", state: "OPEN", stateReason: null, authorAssociation: "OWNER", createdAt: T0, updatedAt: T0, closedAt: null, labels: ["cs:backlog", "cs:s"], labelEvents: [], prs: [], closedBy: null, blockedReason: null, ...overrides };
}

export function task(overrides: Partial<RawIssue> = {}, foulLimit = 2, projectId = "shop-app"): Task {
  const built = buildTask(rawIssue(overrides), projectId, foulLimit);
  if (!built) throw new Error("the issue is hidden");
  return built;
}

export const limits: Config["limits"] = { active_projects: 2, running_tasks: 3, review_queue: 3, heavy_jobs: 1, min_free_memory_percent: 20, fouls_before_stop: 2, stale_hours: 24 };
const project = (id: string, repo: string, priority: number) => ({ id, name: id, code: "AB", repo, path: "/tmp", stack: "web" as const, priority, active: true });
export const projects = [project("shop-app", "acme/shop-app", 1), project("orders-api", "acme/orders-api", 2), project("landing-web", "acme/landing-web", 3)];
