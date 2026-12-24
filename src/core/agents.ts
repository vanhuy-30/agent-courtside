import type { AgentInfo } from "./api.ts";
import { sameRepo } from "./refs.ts";
import type { Task } from "./types.ts";

/** What Courtside uses of an agent-orchestrator (AO) session. */
export interface AgentSession {
  id: string;
  projectId: string;
  issueId: string;
  harness: string;
  status: string;
  branch: string;
  prUrls: string[];
  lastActivity: string | null;
}

export interface Agents {
  byTask: Record<string, AgentInfo>;
  /** Tasks whose agent waits for an answer. */
  needInput: string[];
}

const sameUrl = (a: string, b: string): boolean => a.replace(/\/+$/, "").toLowerCase() === b.replace(/\/+$/, "").toLowerCase();

/** Only an answer without doubt counts. Two candidates are the same as none. */
const only = (tasks: Task[]): Task | undefined => (tasks.length === 1 ? tasks[0] : undefined);

function byIssue(session: AgentSession, tasks: readonly Task[]): Task | undefined {
  const m = /^(?:https:\/\/github\.com\/)?(?:([\w.-]+\/[\w.-]+?)(?:#|\/issues\/))?#?(\d+)$/.exec(session.issueId.trim());
  if (!m) return undefined;
  const repo = m[1];
  const sameNumber = tasks.filter((t) => t.number === Number(m[2]) && (repo === undefined || sameRepo(t.repo, repo)));
  // A bare number needs the project to tell which repo it means.
  return only(repo === undefined ? sameNumber.filter((t) => t.projectId === session.projectId) : sameNumber);
}

/** Finds the task of a session by pull request, then branch, then issue. */
export function taskOf(session: AgentSession, tasks: readonly Task[]): Task | undefined {
  const open = tasks.filter((t) => t.status !== "done");
  return (
    only(open.filter((t) => t.pr && session.prUrls.some((url) => sameUrl(url, t.pr?.url ?? "")))) ??
    only(open.filter((t) => session.branch !== "" && t.pr?.headRef === session.branch)) ??
    byIssue(session, open)
  );
}

export function agentsOf(sessions: readonly AgentSession[], tasks: readonly Task[]): Agents {
  const waits = (s: AgentSession): boolean => s.status === "needs_input";
  const found = new Map<string, AgentSession>();
  for (const session of sessions) {
    const task = taskOf(session, tasks);
    if (!task) continue;
    const other = found.get(task.ref);
    const wins = !other || (waits(session) === waits(other) ? (session.lastActivity ?? "") > (other.lastActivity ?? "") : waits(session));
    if (wins) found.set(task.ref, session);
  }
  return {
    byTask: Object.fromEntries([...found].map(([ref, s]) => [ref, { name: s.harness || s.id, status: s.status, lastActivity: s.lastActivity }])),
    needInput: [...found].filter(([, s]) => waits(s)).map(([ref]) => ref),
  };
}
