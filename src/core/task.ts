import { label, priorityOf, sizeOf, statusLabelsOf } from "./labels.ts";
import { describePr, reviewClock } from "./pr.ts";
import { checkReady, dependsOn, filesInScope } from "./ready.ts";
import type { ProjectNames } from "./refs.ts";
import type { LabelEvent, Message, PrInfo, RawIssue, RawPr, StatusLabel, Task, TaskStatus, Zone } from "./types.ts";

const newest = <T,>(items: readonly T[], at: (item: T) => string): T | undefined =>
  items.reduce<T | undefined>((a, b) => (a === undefined || Date.parse(at(b)) >= Date.parse(at(a)) ? b : a), undefined);

const lastEvent = (events: readonly LabelEvent[], type: LabelEvent["type"], name: string): string | null =>
  newest(events.filter((e) => e.type === type && e.label === name), (e) => e.at)?.at ?? null;

/** Table 4.2 of the spec, top to bottom. `null` means the issue is not shown. */
export function statusOf(issue: RawIssue, pr: RawPr | undefined): TaskStatus | null {
  if (issue.state === "CLOSED") return issue.stateReason === "COMPLETED" ? "done" : null;
  const labels = statusLabelsOf(issue.labels);
  if (labels.includes("blocked")) return "blocked";
  if (pr && !pr.isDraft) return "review";
  if (labels.includes("doing") || pr) return "doing";
  return labels.includes("ready") ? "ready" : "backlog";
}

export function zoneOf(status: TaskStatus, pr: PrInfo | null): Zone | null {
  if (status === "doing") return "perimeter";
  if (status !== "review" || !pr) return null;
  if (pr.review === "changes" || pr.ci === "fail" || pr.ci === "pending") return "mid";
  return pr.review === "pass" ? "rim" : "paint";
}

function since(issue: RawIssue, status: TaskStatus, pr: RawPr | undefined): string {
  if (status === "done") return issue.closedAt ?? issue.updatedAt;
  if (status === "review" && pr) return reviewClock(pr);
  const labelled = lastEvent(issue.labelEvents, "added", label(status as StatusLabel));
  // A draft PR alone makes a task Doing, so there may be no label event to use.
  return labelled ?? (status === "doing" && pr ? pr.createdAt : issue.createdAt);
}

export function buildTask(issue: RawIssue, projectId: string, foulLimit: number, projects: ProjectNames = []): Task | null {
  const labels = statusLabelsOf(issue.labels);
  if (labels.length === 0) return null;
  const open = issue.prs.filter((p) => p.state === "OPEN");
  const rawPr = newest(open, (p) => p.createdAt);
  const status = statusOf(issue, rawPr);
  if (status === null) return null;

  const pr = rawPr && status !== "done" ? describePr(rawPr, foulLimit, lastEvent(issue.labelEvents, "removed", label("blocked")), issue.body) : null;
  const zone = zoneOf(status, pr);
  const notOnDefaultBranch = status === "done" && issue.closedBy !== null && issue.closedBy.baseRef !== issue.closedBy.defaultBranch;

  const warnings: Message[] = [];
  if (status !== "done") {
    if (labels.length > 1) warnings.push({ code: "warning.many_status_labels", params: { used: labels[0] as string } });
    if (open.length > 1) warnings.push({ code: "warning.many_prs", params: { count: open.length, used: rawPr?.number ?? 0 } });
    if (rawPr && rawPr.baseRef !== rawPr.defaultBranch) warnings.push({ code: "warning.pr_base", params: { base: rawPr.baseRef } });
  }
  if (notOnDefaultBranch) warnings.push({ code: "warning.not_on_default_branch", params: { base: issue.closedBy?.baseRef ?? "" } });

  const size = sizeOf(issue.labels);
  return {
    ref: `${issue.repo}#${issue.number}`,
    projectId,
    repo: issue.repo,
    number: issue.number,
    title: issue.title,
    body: issue.body,
    url: issue.url,
    status,
    priority: priorityOf(issue.labels),
    size,
    since: since(issue, status, rawPr),
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    closedAt: issue.closedAt,
    pr,
    running: zone === "perimeter" || zone === "mid",
    awaitingReview: zone === "paint" || zone === "rim",
    zone,
    blockedReason: status === "blocked" ? issue.blockedReason : null,
    notOnDefaultBranch,
    warnings,
    readyProblems: checkReady({ body: issue.body, size, authorAssociation: issue.authorAssociation }),
    filesInScope: filesInScope(issue.body),
    dependsOn: dependsOn(issue.body, issue.repo, projects),
  };
}

/** Draft pull requests count too: an agent may keep failing before it asks for a review. */
export const hasFouledOut = (t: Task): boolean => (t.status === "review" || t.status === "doing") && Boolean(t.pr?.fouledOut);
