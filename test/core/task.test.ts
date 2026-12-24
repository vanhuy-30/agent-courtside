import { describe, expect, it } from "vitest";
import { buildTask } from "../../src/core/task.ts";
import type { RawIssue } from "../../src/core/types.ts";
import { at, check, commit, rawIssue, rawPr, reviewStatus, T0, task } from "./raw.ts";

const statusOf = (overrides: Partial<RawIssue>) => buildTask(rawIssue(overrides), "shop-app", 2)?.status ?? null;

describe("displayed status (table 4.2)", () => {
  it("1: closed as completed is Done", () => {
    expect(statusOf({ state: "CLOSED", stateReason: "COMPLETED", labels: ["cs:doing"] })).toBe("done");
  });
  it.each(["NOT_PLANNED", "DUPLICATE", null])("2: closed for another reason (%s) is hidden", (stateReason) => {
    expect(statusOf({ state: "CLOSED", stateReason })).toBeNull();
  });
  it("3: cs:blocked is Blocked, even with an open PR", () => {
    expect(statusOf({ labels: ["cs:blocked"], prs: [rawPr()] })).toBe("blocked");
  });
  it("4: an open PR that is not a draft is Review", () => {
    expect(statusOf({ labels: ["cs:doing"], prs: [rawPr()] })).toBe("review");
    expect(statusOf({ labels: ["cs:backlog"], prs: [rawPr()] })).toBe("review");
  });
  it("5: cs:doing or an open draft PR is Doing", () => {
    expect(statusOf({ labels: ["cs:doing"] })).toBe("doing");
    expect(statusOf({ labels: ["cs:ready"], prs: [rawPr({ isDraft: true })] })).toBe("doing");
  });
  it("6: cs:ready is Ready", () => expect(statusOf({ labels: ["cs:ready"] })).toBe("ready"));
  it("7: anything else is Backlog", () => expect(statusOf({ labels: ["cs:backlog"] })).toBe("backlog"));
  it("ignores issues without a status label", () => {
    expect(statusOf({ labels: ["bug", "cs:p0", "cs:s"] })).toBeNull();
  });
});

describe("several labels and pull requests", () => {
  it("uses blocked > doing > ready > backlog and warns", () => {
    const t = task({ labels: ["cs:backlog", "cs:ready", "cs:doing"] });
    expect(t.status).toBe("doing");
    expect(t.warnings).toContainEqual({ code: "warning.many_status_labels", params: { used: "doing" } });
  });
  it("uses the newest open PR and warns", () => {
    const t = task({ prs: [rawPr({ number: 5, createdAt: at(5) }), rawPr({ number: 9, createdAt: at(3) })] });
    expect(t.pr?.number).toBe(5);
    expect(t.warnings).toContainEqual({ code: "warning.many_prs", params: { count: 2, used: 5 } });
  });
  it("ignores merged and closed PRs, so a reopened issue goes back to its label", () => {
    const t = task({ labels: ["cs:ready"], prs: [rawPr({ state: "MERGED" }), rawPr({ state: "CLOSED" })] });
    expect(t).toMatchObject({ status: "ready", pr: null });
  });
  it("warns when an open PR does not target the default branch", () => {
    expect(task({ prs: [rawPr({ baseRef: "feature" })] }).warnings).toContainEqual({ code: "warning.pr_base", params: { base: "feature" } });
  });
  it("marks a task closed by a stacked PR as not on the main branch", () => {
    const closed = { state: "CLOSED", stateReason: "COMPLETED", closedAt: at(9) } as const;
    const stacked = task({ ...closed, closedBy: { number: 3, baseRef: "feature", defaultBranch: "main" } });
    expect(stacked).toMatchObject({ status: "done", notOnDefaultBranch: true, warnings: [{ code: "warning.not_on_default_branch" }] });
    expect(task({ ...closed, closedBy: { number: 3, baseRef: "main", defaultBranch: "main" } })).toMatchObject({ notOnDefaultBranch: false, warnings: [] });
    expect(task(closed).notOnDefaultBranch).toBe(false);
  });
});

describe("place on the court", () => {
  const zone = (contexts: Parameters<typeof commit>[1]) => task({ prs: [rawPr({ commits: [commit("a1", contexts)] })] });
  it("puts Doing outside the arc and counts it as running", () => {
    expect(task({ labels: ["cs:doing"] })).toMatchObject({ zone: "perimeter", running: true, awaitingReview: false });
  });
  it.each([
    ["CI running", [check(null)]],
    ["CI failed", [check("FAILURE")]],
    ["changes requested", [check("SUCCESS"), reviewStatus("FAILURE")]],
  ])("mid range: %s", (_name, contexts) => expect(zone(contexts)).toMatchObject({ zone: "mid", running: true, awaitingReview: false }));
  it.each([
    ["CI passed", [check("SUCCESS")]],
    ["no CI", []],
  ])("paint: %s and not reviewed", (_name, contexts) => expect(zone(contexts)).toMatchObject({ zone: "paint", running: false, awaitingReview: true }));
  it("rim: review passed, still waiting for the merge", () => {
    expect(zone([check("SUCCESS"), reviewStatus("SUCCESS")])).toMatchObject({ zone: "rim", running: false, awaitingReview: true });
  });
  it("keeps Blocked off the court", () => {
    expect(task({ labels: ["cs:blocked"], prs: [rawPr()] })).toMatchObject({ zone: null, running: false, awaitingReview: false });
  });
});

describe("time in status", () => {
  it("starts when the current label was last added", () => {
    const labelEvents = [
      { type: "added" as const, label: "cs:ready", at: at(1) },
      { type: "added" as const, label: "cs:doing", at: at(2) },
      { type: "added" as const, label: "cs:doing", at: at(6) },
    ];
    expect(task({ labels: ["cs:doing"], labelEvents }).since).toBe(at(6));
  });
  it("for Review, uses the latest of ready, commit, check and review", () => {
    const pr = (contexts: Parameters<typeof commit>[1], readyAt: string | null = null) => task({ prs: [rawPr({ readyAt, commits: [commit("a1", contexts, at(3))] })] }).since;
    expect(pr([])).toBe(at(3));
    expect(pr([], at(4))).toBe(at(4));
    expect(pr([check("SUCCESS", "test", at(5))], at(4))).toBe(at(5));
    expect(pr([check("SUCCESS", "test", at(5)), reviewStatus("SUCCESS", at(8))])).toBe(at(8));
  });
  it("falls back to the creation time", () => expect(task().since).toBe(T0));
});
