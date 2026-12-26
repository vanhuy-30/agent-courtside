import { packOf } from "./pack.ts";
import type { CiState, PrInfo, RawCommit, RawContext, RawPr, ReviewResult } from "./types.ts";

export const REVIEW_CONTEXT = "courtside/review";
const FAILED = new Set(["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE"]);
const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

const isReviewStatus = (c: RawContext): boolean => c.kind === "status" && c.name === REVIEW_CONTEXT;
const time = (iso: string | null | undefined): number => (iso ? Date.parse(iso) : 0);

/** Keeps the newest run of every check and drops the Courtside review status. */
export function latestChecks(contexts: readonly RawContext[]): RawContext[] {
  const byKey = new Map<string, RawContext>();
  for (const c of contexts) {
    if (isReviewStatus(c)) continue;
    const seen = byKey.get(c.key);
    // A run that has not started yet is newer than any run that has.
    if (!seen || (c.startedAt ? time(c.startedAt) : Infinity) >= (seen.startedAt ? time(seen.startedAt) : Infinity)) byKey.set(c.key, c);
  }
  return [...byKey.values()];
}

export function ciOf(contexts: readonly RawContext[]): CiState {
  const checks = latestChecks(contexts);
  if (checks.length === 0) return "none";
  if (checks.some((c) => c.result !== null && FAILED.has(c.result))) return "fail";
  // Anything that is neither failed nor passed (running, cancelled, unknown) is not finished.
  return checks.every((c) => c.result !== null && PASSED.has(c.result)) ? "pass" : "pending";
}

/** Result for one commit. When the status and GitHub reviews disagree, "changes" wins. */
export function reviewOf(commit: RawCommit, pr: Pick<RawPr, "reviews">): { result: ReviewResult; at: string | null } {
  const results: { result: ReviewResult; at: string | null }[] = [];
  const status = commit.contexts.filter(isReviewStatus).sort((a, b) => time(b.startedAt) - time(a.startedAt))[0];
  if (status?.result === "SUCCESS") results.push({ result: "pass", at: status.startedAt });
  if (status?.result === "FAILURE") results.push({ result: "changes", at: status.startedAt });

  const latestByAuthor = new Map<string, RawPr["reviews"][number]>();
  for (const r of pr.reviews) {
    if (r.commit !== commit.oid || !r.trusted || !["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(r.state)) continue;
    const seen = latestByAuthor.get(r.author);
    if (!seen || time(r.submittedAt) >= time(seen.submittedAt)) latestByAuthor.set(r.author, r);
  }
  for (const r of latestByAuthor.values()) {
    if (r.state === "APPROVED") results.push({ result: "pass", at: r.submittedAt });
    if (r.state === "CHANGES_REQUESTED") results.push({ result: "changes", at: r.submittedAt });
  }
  return results.find((r) => r.result === "changes") ?? results[0] ?? { result: "none", at: null };
}

const isFoul = (commit: RawCommit, pr: RawPr): boolean =>
  ciOf(commit.contexts) === "fail" || reviewOf(commit, pr).result === "changes";

export function headCommit(pr: RawPr): RawCommit | undefined {
  return pr.commits.find((c) => c.oid === pr.headOid) ?? pr.commits.at(-1);
}

/** `issue` is the text of its task. `resetAt` is when the task was last unblocked: earlier commits no longer count. */
export function describePr(pr: RawPr, foulLimit: number, resetAt: string | null, issue: string | null = null): PrInfo {
  const head = headCommit(pr);
  const ci = head ? ciOf(head.contexts) : "none";
  const review = head ? reviewOf(head, pr).result : "none";
  const fouls = pr.commits.slice(-20).filter((c) => time(c.committedAt) > time(resetAt) && isFoul(c, pr)).length;
  return {
    number: pr.number,
    repo: pr.repo,
    title: pr.title,
    url: pr.url,
    isDraft: pr.isDraft,
    baseRef: pr.baseRef,
    headRef: pr.headRef,
    headOid: pr.headOid,
    ci,
    review,
    fouls,
    fouledOut: fouls >= foulLimit && (ci === "fail" || review === "changes"),
    failingChecks: head ? latestChecks(head.contexts).filter((c) => c.result !== null && FAILED.has(c.result)).map((c) => c.name) : [],
    pack: packOf(pr, issue),
  };
}

/** When a PR last changed in a way that matters to the reviewer. */
export function reviewClock(pr: RawPr): string {
  const head = headCommit(pr);
  const times = [
    pr.readyAt ?? pr.createdAt,
    head?.committedAt,
    ...(head ? latestChecks(head.contexts).map((c) => c.completedAt) : []),
    head ? reviewOf(head, pr).at : null,
  ].filter((t): t is string => Boolean(t));
  return times.reduce((a, b) => (time(b) > time(a) ? b : a));
}
