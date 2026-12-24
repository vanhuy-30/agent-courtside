import { describe, expect, it } from "vitest";
import { ciOf, describePr } from "../../src/core/pr.ts";
import type { RawPr } from "../../src/core/types.ts";
import { at, check, commit, rawPr, reviewStatus, task } from "./raw.ts";

describe("CI", () => {
  it.each(["FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE"])("%s fails", (r) => expect(ciOf([check("SUCCESS", "a"), check(null, "b"), check(r, "c")])).toBe("fail"));
  it.each([null, "CANCELLED", "STALE", "ACTION_REQUIRED", "SOMETHING_NEW"])("%s is not finished", (r) => expect(ciOf([check("SUCCESS", "a"), check(r, "b")])).toBe("pending"));
  it("passes on success, neutral and skipped", () => expect(ciOf([check("SUCCESS", "a"), check("NEUTRAL", "b"), check("SKIPPED", "c")])).toBe("pass"));
  it("is none without checks", () => expect(ciOf([])).toBe("none"));
  it("does not mix in courtside/review", () => {
    expect(ciOf([reviewStatus("FAILURE")])).toBe("none");
    expect(ciOf([check("SUCCESS"), reviewStatus("FAILURE")])).toBe("pass");
    expect(ciOf([check("FAILURE"), reviewStatus("SUCCESS")])).toBe("fail");
  });
  it("only counts the newest run of a check, in any order", () => {
    const old = check("FAILURE", "test", at(1));
    const rerun = check("SUCCESS", "test", at(2));
    expect(ciOf([old, rerun])).toBe("pass");
    expect(ciOf([rerun, old])).toBe("pass");
    expect(ciOf([check(null, "test", null), rerun])).toBe("pending");
  });
});

const describeWith = (overrides: Partial<RawPr>, resetAt: string | null = null) => describePr(rawPr(overrides), 2, resetAt);

describe("review result", () => {
  const review = (state: string, commitOid = "a1", more: object = {}) => ({ state, author: "ann", trusted: true, submittedAt: at(3), commit: commitOid, ...more });
  it("reads the commit status", () => {
    expect(describeWith({ commits: [commit("a1", [reviewStatus("SUCCESS")])] }).review).toBe("pass");
    expect(describeWith({ commits: [commit("a1", [reviewStatus("FAILURE")])] }).review).toBe("changes");
    expect(describeWith({}).review).toBe("none");
  });
  it("forgets the result when a new commit arrives", () => {
    expect(describeWith({ commits: [commit("a1", [reviewStatus("SUCCESS")]), commit("b2")], reviews: [review("APPROVED")] }).review).toBe("none");
  });
  it("counts GitHub reviews of the newest commit", () => {
    expect(describeWith({ reviews: [review("APPROVED")] }).review).toBe("pass");
    expect(describeWith({ reviews: [review("COMMENTED")] }).review).toBe("none");
    expect(describeWith({ reviews: [review("CHANGES_REQUESTED"), review("APPROVED", "a1", { submittedAt: at(4) })] }).review).toBe("pass");
  });
  it("lets changes requested win a disagreement", () => {
    expect(describeWith({ commits: [commit("a1", [reviewStatus("SUCCESS")])], reviews: [review("CHANGES_REQUESTED")] }).review).toBe("changes");
    expect(describeWith({ commits: [commit("a1", [reviewStatus("FAILURE")])], reviews: [review("APPROVED")] }).review).toBe("changes");
  });
  it("ignores reviews from strangers", () => expect(describeWith({ reviews: [review("APPROVED", "a1", { trusted: false })] }).review).toBe("none"));
});

describe("fouls", () => {
  const bad = (oid: string, hours: number) => commit(oid, [check("FAILURE")], at(hours));
  it("counts a commit once, even when CI fails and changes are requested", () => {
    expect(describeWith({ commits: [commit("a1", [check("FAILURE"), reviewStatus("FAILURE")])] }).fouls).toBe(1);
  });
  it("does not count commits without checks", () => {
    expect(describeWith({ commits: [commit("a1"), bad("b2", 2)] })).toMatchObject({ fouls: 1, fouledOut: false });
  });
  it("fouls out at the limit while the newest commit still fails", () => {
    expect(describeWith({ commits: [bad("a1", 1), bad("b2", 2)] })).toMatchObject({ fouls: 2, fouledOut: true, failingChecks: ["test"] });
  });
  it("is no longer fouled out once the newest commit is fixed", () => {
    expect(describeWith({ commits: [bad("a1", 1), bad("b2", 2), commit("c3", [check("SUCCESS")], at(3))] })).toMatchObject({ fouls: 2, fouledOut: false });
  });
  it("starts again from zero after Blocked is removed", () => {
    const prs = [rawPr({ commits: [bad("a1", 1), bad("b2", 2), bad("c3", 6)] })];
    const labelEvents = [{ type: "removed" as const, label: "cs:blocked", at: at(5) }];
    expect(task({ labels: ["cs:ready"], prs }).pr).toMatchObject({ fouls: 3, fouledOut: true });
    expect(task({ labels: ["cs:ready"], prs, labelEvents }).pr).toMatchObject({ fouls: 1, fouledOut: false });
  });
  it("looks at the newest 20 commits", () => {
    expect(describeWith({ commits: Array.from({ length: 25 }, (_, i) => bad(`c${i}`, i + 1)) }).fouls).toBe(20);
  });
});
