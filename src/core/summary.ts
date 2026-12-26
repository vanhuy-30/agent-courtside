import { readyOrder, runningProjects } from "./next.ts";
import type { SessionInfo } from "./sessions.ts";
import { hasFouledOut } from "./task.ts";
import type { Config, Message, Project, Task, TaskStatus } from "./types.ts";

export type NeedKind = "memory" | "session_waiting" | "session_stopped" | "session_lost" | "blocked" | "agent_input" | "merge" | "fouls" | "review" | "stale";
export type NeedAction = "reply" | "open_pr" | "open_task" | "open_checks" | "open_session" | "none";

export interface Need {
  kind: NeedKind;
  ref: string | null;
  /** Key of the session, when the line is about one. */
  session: string | null;
  detail: Message;
  action: NeedAction;
}

export interface Counts {
  running: number;
  activeProjects: number;
  reviewQueue: number;
  doneThisWeek: number;
}

export interface ProjectSummary extends Omit<Project, "path"> {
  counts: Record<TaskStatus, number>;
  running: number;
  awaitingReview: number;
  doneThisWeek: number;
  lastActivity: string | null;
}

/** Monday 00:00 in the machine's time zone. */
export function weekStart(now: Date): Date {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/** Closed issues are loaded from here on: seven days back or Monday, whichever is earlier. */
export function closedSince(now: Date): Date {
  return new Date(Math.min(weekStart(now).getTime(), now.getTime() - 7 * 86_400_000));
}

const doneSince = (tasks: readonly Task[], from: Date): Task[] =>
  tasks.filter((t) => t.status === "done" && Date.parse(t.since) >= from.getTime());

export function countsOf(tasks: readonly Task[], now: Date): Counts {
  return {
    running: tasks.filter((t) => t.running).length,
    activeProjects: runningProjects(tasks).size,
    reviewQueue: tasks.filter((t) => t.awaitingReview).length,
    doneThisWeek: doneSince(tasks, weekStart(now)).length,
  };
}

export const isStale = (task: Task, staleHours: number, now: Date): boolean =>
  task.running && now.getTime() - Date.parse(task.since) > staleHours * 3_600_000;

/** Sessions come sorted, the most urgent first. */
function sessionNeeds(sessions: readonly SessionInfo[]): Need[] {
  return sessions.flatMap((s): Need[] => {
    if (s.status === "busy" || s.status === "idle") return [];
    const why = s.status === "waiting" ? (s.waitingFor ?? "other") : s.status === "stopped" ? (s.problem ?? "unknown") : s.status;
    const kind = s.status === "waiting" ? "session_waiting" : s.status === "lost" ? "session_lost" : "session_stopped";
    return [{ kind, ref: null, session: s.key, detail: { code: `need.session.${why}`, params: { name: s.name ?? s.folder } }, action: "open_session" }];
  });
}

/** The "Needs you" list. A task appears once, under its first matching reason. */
export function needsOf(
  tasks: readonly Task[],
  limits: Config["limits"],
  now: Date,
  extra: { memoryWaiting: number; agentInput: readonly string[]; sessions: readonly SessionInfo[] },
): Need[] {
  const oldest = [...tasks].sort((a, b) => Date.parse(a.since) - Date.parse(b.since));
  const seen = new Set<string>();
  const pick = (kind: NeedKind, action: NeedAction, match: (t: Task) => boolean, detail: (t: Task) => Message): Need[] =>
    oldest.flatMap((t) => {
      if (seen.has(t.ref) || !match(t)) return [];
      seen.add(t.ref);
      return [{ kind, ref: t.ref, session: null, detail: detail(t), action }];
    });
  const memory: Need[] = extra.memoryWaiting > 0 ? [{ kind: "memory", ref: null, session: null, detail: { code: "need.memory", params: { count: extra.memoryWaiting } }, action: "none" }] : [];
  return [
    ...memory,
    ...sessionNeeds(extra.sessions),
    ...pick("blocked", "reply", (t) => t.status === "blocked", (t) => (t.blockedReason ? { code: "need.blocked", params: { reason: t.blockedReason } } : { code: "need.blocked_no_reason" })),
    ...pick("agent_input", "open_task", (t) => t.status !== "done" && extra.agentInput.includes(t.ref), (t) => ({ code: "need.agent_input", params: { title: t.title } })),
    ...pick("merge", "open_pr", (t) => t.zone === "rim", (t) => ({ code: "need.merge", params: { title: t.title } })),
    ...pick("fouls", "open_checks", hasFouledOut, (t) => ({ code: "need.fouls", params: { title: t.title, count: t.pr?.fouls ?? 0 } })).map((need): Need => {
      // When only a review asked for changes, the checks page shows nothing but green.
      const failing = tasks.find((t) => t.ref === need.ref)?.pr?.ci === "fail";
      return failing ? need : { ...need, action: "open_pr" };
    }),
    ...pick("review", "open_pr", (t) => t.zone === "paint", (t) => ({ code: "need.review", params: { title: t.title } })),
    ...pick("stale", "open_task", (t) => isStale(t, limits.stale_hours, now), (t) => ({ code: "need.stale", params: { title: t.title } })),
  ];
}

export function projectSummaries(tasks: readonly Task[], projects: readonly Project[], now: Date): ProjectSummary[] {
  return projects.map(({ path: _path, ...project }) => {
    const own = tasks.filter((t) => t.projectId === project.id);
    const counts: Record<TaskStatus, number> = { backlog: 0, ready: 0, doing: 0, review: 0, blocked: 0, done: 0 };
    for (const t of own) counts[t.status] += 1;
    const activity = own.map((t) => Math.max(Date.parse(t.updatedAt), Date.parse(t.since)));
    return {
      ...project,
      counts,
      running: own.filter((t) => t.running).length,
      awaitingReview: own.filter((t) => t.awaitingReview).length,
      doneThisWeek: doneSince(own, weekStart(now)).length,
      lastActivity: activity.length ? new Date(Math.max(...activity)).toISOString() : null,
    };
  });
}

export const benchOf = (tasks: readonly Task[], config: Pick<Config, "projects">): string[] =>
  tasks.filter((t) => t.status === "ready").sort(readyOrder(config)).map((t) => t.ref);

export interface Standup {
  since: string;
  needs: (Need & { title: string | null; url: string | null })[];
  running: Pick<Task, "ref" | "title" | "status" | "since" | "url">[];
  done: Pick<Task, "ref" | "title" | "closedAt" | "url">[];
  idleProjects: { id: string; name: string; lastActivity: string | null }[];
}

export function standupOf(tasks: readonly Task[], needs: readonly Need[], projects: readonly ProjectSummary[], from: Date): Standup {
  const find = (ref: string | null): Task | undefined => tasks.find((t) => t.ref === ref);
  const needed = new Set(needs.map((n) => n.ref));
  return {
    since: from.toISOString(),
    needs: needs.map((n) => ({ ...n, title: find(n.ref)?.title ?? null, url: find(n.ref)?.url ?? null })),
    running: tasks.filter((t) => t.running && !needed.has(t.ref)).map(({ ref, title, status, since, url }) => ({ ref, title, status, since, url })),
    done: doneSince(tasks, from).map(({ ref, title, closedAt, url }) => ({ ref, title, closedAt, url })),
    idleProjects: projects
      .filter((p) => p.active && p.running === 0 && (p.lastActivity === null || Date.parse(p.lastActivity) < from.getTime()))
      .map(({ id, name, lastActivity }) => ({ id, name, lastActivity })),
  };
}
