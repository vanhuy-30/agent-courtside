/** What the CLI and the local server both do. Rules live in src/core; this file connects them to GitHub. */
import { label, PRIORITIES, sizeOf, STATUS_LABELS, statusLabelsOf } from "../core/labels.ts";
import { capacityProblems, type DependencyState } from "../core/next.ts";
import { describePr } from "../core/pr.ts";
import { checkReady } from "../core/ready.ts";
import { isRepoRef, parseRef, refKey, sameRepo, type Ref } from "../core/refs.ts";
import { closedSince } from "../core/summary.ts";
import { buildTask } from "../core/task.ts";
import type { Config, Message, Priority, Project, PullInfo, RawIssue, Size, StatusLabel, Task } from "../core/types.ts";
import { CourtsideError, EXIT, toMessage } from "./errors.ts";
import * as github from "./github.ts";
import { locksDir } from "./home.ts";
import { exclusively } from "./locks.ts";

export interface RepoError {
  projectId: string;
  repo: string;
  error: Message;
}

export interface Board {
  tasks: Task[];
  /** Open pull requests without a task. */
  pulls: PullInfo[];
  errors: RepoError[];
}

const toTask = (issue: RawIssue, project: Project, config: Config): Task | null => buildTask(issue, project.id, config.limits.fouls_before_stop, config.projects);

export async function loadProject(project: Project, config: Config, closedFrom: Date): Promise<Omit<Board, "errors">> {
  const issues = await github.fetchRepo(project.repo, closedFrom);
  const pulls = await github.fetchPulls(project.repo, issues);
  return {
    tasks: issues.map((i) => toTask(i, project, config)).filter((t): t is Task => t !== null),
    pulls: pulls.map((p) => ({ projectId: project.id, pr: describePr(p, config.limits.fouls_before_stop, null), author: p.author, updatedAt: p.updatedAt })),
  };
}

/** Loads every project at once. A repo that fails is reported and does not affect the others. */
export async function loadBoard(config: Config, projects: readonly Project[] = config.projects, closedFrom = closedSince(new Date())): Promise<Board> {
  const results = await Promise.all(
    projects.map(async (project): Promise<Board> => {
      try {
        return { ...(await loadProject(project, config, closedFrom)), errors: [] };
      } catch (error) {
        return { tasks: [], pulls: [], errors: [{ projectId: project.id, repo: project.repo, error: toMessage(error) }] };
      }
    }),
  );
  return { tasks: results.flatMap((r) => r.tasks), pulls: results.flatMap((r) => r.pulls), errors: results.flatMap((r) => r.errors) };
}

/** Looks up dependencies of ready tasks that are not on the board, such as issues closed long ago. */
export async function loadDependencies(tasks: readonly Task[]): Promise<Record<string, DependencyState>> {
  const known = new Set(tasks.map((t) => refKey(t.repo, t.number)));
  const wanted = new Map(tasks.filter((t) => t.status === "ready").flatMap((t) => t.dependsOn).map((r) => [r.toLowerCase(), r]));
  const missing = [...wanted].filter(([key]) => !known.has(key));
  const states = await Promise.all(
    missing.map(async ([key, ref]): Promise<[string, DependencyState]> => {
      if (!isRepoRef(ref)) return [key, "unknown"];
      const [repo = "", number = ""] = ref.split("#");
      return [key, await github.fetchDependency({ repo, number: Number(number) })];
    }),
  );
  return Object.fromEntries(states);
}

export function projectById(config: Config, id: string): Project {
  const project = config.projects.find((p) => p.id === id);
  if (!project) throw new CourtsideError("error.unknown_project", { id }, EXIT.usage);
  return project;
}

/** Resolves a reference and makes sure its repo is one Courtside may write to. */
export function resolveRef(config: Config, text: string): { ref: Ref; project: Project } {
  const ref = parseRef(text, config);
  if (!ref) throw new CourtsideError("error.bad_ref", { ref: text }, EXIT.usage);
  const project = config.projects.find((p) => sameRepo(p.repo, ref.repo));
  if (!project) throw new CourtsideError("error.repo_not_in_config", { repo: ref.repo }, EXIT.usage);
  return { ref: { repo: project.repo, number: ref.number }, project };
}

const readyProblems = (issue: RawIssue): Message[] =>
  checkReady({ body: issue.body, size: sizeOf(issue.labels), authorAssociation: issue.authorAssociation });

export async function checkTask(config: Config, text: string): Promise<{ ref: string; title: string; problems: Message[] }> {
  const { ref } = resolveRef(config, text);
  const issue = await github.fetchIssue(ref);
  return { ref: `${ref.repo}#${ref.number}`, title: issue.title, problems: readyProblems(issue) };
}

export interface MoveOptions {
  reason?: string | undefined;
  force?: boolean;
}

export interface Moved {
  ref: string;
  title: string;
  /** Where it was before. */
  from: StatusLabel | null;
}

export async function moveTask(config: Config, text: string, to: StatusLabel, options: MoveOptions = {}): Promise<Moved> {
  const { ref, project } = resolveRef(config, text);
  const reason = options.reason?.trim();
  if (to === "blocked" && !reason) throw new CourtsideError("error.reason_required", {}, EXIT.usage);

  const move = async (): Promise<Moved> => {
    const issue = await github.fetchIssue(ref);
    const name = `${ref.repo}#${ref.number}`;
    if (issue.state === "CLOSED") throw new CourtsideError("error.issue_closed", { ref: name }, EXIT.notEligible);
    const current = statusLabelsOf(issue.labels);
    const alreadyThere = current.length === 1 && current[0] === to;

    if (!options.force && !alreadyThere && (to === "ready" || to === "doing")) {
      const problems = readyProblems(issue);
      if (problems.length > 0) throw new CourtsideError("error.not_ready", { ref: name }, EXIT.notEligible, problems);
    }
    if (!options.force && !alreadyThere && to === "doing") await checkCapacity(config, issue, project);

    if (reason) await github.comment(ref, to === "blocked" ? `${github.BLOCKED_MARK}\n**Blocked:** ${reason}` : reason);
    await github.swapLabel(ref, issue.labels, STATUS_LABELS, to);
    return { ref: name, title: issue.title, from: current[0] ?? null };
  };
  // Two agents that start at the same moment must not both take the last place.
  return to === "doing" ? exclusively(locksDir(), "moves", move) : move();
}

async function checkCapacity(config: Config, issue: RawIssue, project: Project): Promise<void> {
  const { tasks, errors } = await loadBoard(config);
  const failed = errors[0];
  if (failed) throw new CourtsideError("error.capacity_unknown", { repo: failed.repo }, EXIT.error, [failed.error]);
  const own = (t: Task): boolean => sameRepo(t.repo, issue.repo) && t.number === issue.number;
  const task = tasks.find(own) ?? toTask({ ...issue, labels: [...issue.labels, label("ready")] }, project, config);
  if (!task || task.running) return;
  const problems = capacityProblems(task, tasks.filter((t) => t.running && !own(t)), config.limits);
  if (problems.length > 0) throw new CourtsideError("error.no_capacity", { ref: task.ref }, EXIT.notEligible, problems);
}

export async function setPriority(config: Config, text: string, priority: Priority): Promise<void> {
  const { ref } = resolveRef(config, text);
  const issue = await github.fetchIssue(ref);
  if (statusLabelsOf(issue.labels).length === 0) throw new CourtsideError("error.not_managed", { ref: text }, EXIT.notEligible);
  await github.swapLabel(ref, issue.labels, PRIORITIES, priority);
}

export async function createTask(config: Config, input: { projectId: string; title: string; body: string; size: Size; priority: Priority }): Promise<{ ref: string; url: string }> {
  const project = projectById(config, input.projectId);
  const issue = await github.createIssue(project.repo, input);
  return { ref: `${project.repo}#${issue.number}`, url: issue.url };
}

export async function reviewTask(config: Config, text: string, result: "pass" | "changes", note: string): Promise<{ ref: string; pr: number; sha: string; url: string }> {
  const { ref } = resolveRef(config, text);
  const issue = await github.fetchIssue(ref);
  const pr = issue.prs.filter((p) => p.state === "OPEN").sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  if (!pr) throw new CourtsideError("error.no_open_pr", { ref: `${ref.repo}#${ref.number}` }, EXIT.notEligible);
  if (!github.inConfig(pr.repo, config.projects)) throw new CourtsideError("error.repo_not_in_config", { repo: pr.repo }, EXIT.usage);
  await github.setReviewStatus(pr.repo, pr.headOid, result, note);
  const verdict = result === "pass" ? "**Courtside review: pass**" : "**Courtside review: changes requested**";
  await github.comment({ repo: pr.repo, number: pr.number }, `${verdict} (${pr.headOid.slice(0, 7)})\n\n${note}`);
  return { ref: `${ref.repo}#${ref.number}`, pr: pr.number, sha: pr.headOid, url: pr.url };
}

