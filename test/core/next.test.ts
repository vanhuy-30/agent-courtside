import { describe, expect, it } from "vitest";
import { planNext, type NextInput } from "../../src/core/next.ts";
import type { RawIssue, Task } from "../../src/core/types.ts";
import { body } from "../fixtures/world.ts";
import { at, check, commit, limits, projects, rawPr, reviewStatus, task } from "./raw.ts";

let counter = 0;
const make = (status: string, overrides: Partial<RawIssue> = {}, projectId = "shop-app"): Task => {
  counter += 1;
  const number = overrides.number ?? counter;
  return task({ number, repo: `acme/${projectId}`, labels: [`cs:${status}`, "cs:s"], body: body(`src/part-${number}/**`), ...overrides }, 2, projectId);
};
const plan = (tasks: Task[], more: Partial<NextInput> = {}) => planNext({ tasks, config: { limits, projects }, dependencies: {}, ...more });
const reasons = (tasks: Task[], more?: Partial<NextInput>) => plan(tasks, more).skipped.flatMap((s) => s.reasons.map((r) => r.code));
const withPr = (contexts: Parameters<typeof commit>[1]) => ({ prs: [rawPr({ commits: [commit("a1", contexts)] })] });

describe("what to run next", () => {
  it("suggests a ready task", () => {
    const ready = make("ready");
    expect(plan([ready])).toMatchObject({ run: [{ ref: ready.ref }], skipped: [], handleFirst: [], hold: null });
  });
  it("skips when all running slots are taken", () => expect(reasons([make("doing"), make("doing"), make("doing"), make("ready")])).toEqual(["next.running_full"]));
  it("skips a project that is off", () => {
    const off = projects.map((p) => ({ ...p, active: false }));
    expect(reasons([make("ready")], { config: { limits, projects: off } })).toEqual(["next.project_inactive"]);
  });
  it("skips a new project when enough projects run, but not a running one", () => {
    const result = plan([make("doing"), make("doing", {}, "orders-api"), make("ready", {}, "landing-web"), make("ready", { number: 900 })]);
    expect(result.run).toEqual([expect.objectContaining({ ref: "acme/shop-app#900" })]);
    expect(result.skipped[0]?.reasons.map((r) => r.code)).toContain("next.projects_full");
  });
  it.each([
    ["open", { "acme/other#5": "open" }, "next.depends_open"],
    ["unknown", {}, "next.depends_unknown"],
    ["not on the main branch", { "acme/other#5": "not_on_default_branch" }, "next.depends_not_on_default_branch"],
  ] as const)("skips when a dependency is %s", (_name, dependencies, code) => {
    expect(reasons([make("ready", { body: body("x", { depends: "Acme/other#5" }) })], { dependencies })).toEqual([code]);
  });
  it("reads dependencies on the board, including the stacked case", () => {
    const depends = (n: number) => make("ready", { body: body("x", { depends: `#${n}` }) });
    const closed = { state: "CLOSED", stateReason: "COMPLETED", closedAt: at(5) } as const;
    expect(reasons([make("doing", { number: 501, ...closed }), depends(501)])).toEqual([]);
    expect(reasons([make("backlog", { number: 502 }), depends(502)])).toEqual(["next.depends_open"]);
    expect(reasons([make("doing", { number: 503, ...closed, closedBy: { number: 1, baseRef: "feature", defaultBranch: "main" } }), depends(503)])).toEqual(["next.depends_not_on_default_branch"]);
  });
  it("skips when files overlap with a running task of the same repo only", () => {
    const scope = { body: body("lib/**") };
    expect(reasons([make("doing", scope), make("ready", { body: body("lib/a.dart") })])).toEqual(["next.overlap"]);
    expect(reasons([make("doing", scope, "orders-api"), make("ready", { body: body("lib/a.dart") })])).toEqual([]);
  });
  it("checks the Ready rules again, because labels can be set by hand", () => {
    expect(reasons([make("ready", { labels: ["cs:ready"] })])).toEqual(["ready.no_size"]);
    expect(reasons([make("ready", { authorAssociation: "NONE" })])).toEqual(["ready.untrusted_author"]);
  });
  it("only suggests tasks that can run together", () => {
    const result = plan([make("ready", { number: 701, body: body("lib/**") }), make("ready", { number: 702, body: body("lib/a.dart") }), make("ready", { number: 703 })]);
    expect(result.run.map((r) => r.ref)).toEqual(["acme/shop-app#701", "acme/shop-app#703"]);
    expect(result.skipped).toEqual([expect.objectContaining({ ref: "acme/shop-app#702", reasons: [{ code: "next.overlap", params: { ref: "acme/shop-app#701" } }] })]);
  });
  it("sorts by task priority, project priority, size, then age", () => {
    const label = (p: string, s: string) => ({ labels: ["cs:ready", `cs:${p}`, `cs:${s}`] });
    const tasks = [
      make("ready", { number: 5, ...label("p1", "s"), createdAt: at(2) }),
      make("ready", { number: 4, ...label("p1", "s"), createdAt: at(1) }),
      make("ready", { number: 3, ...label("p1", "m") }),
      make("ready", { number: 2, ...label("p1", "s") }, "orders-api"),
      make("ready", { number: 1, ...label("p0", "m") }, "orders-api"),
    ];
    const wide = { ...limits, running_tasks: 5 };
    expect(plan(tasks, { config: { limits: wide, projects } }).run.map((r) => Number(r.ref.split("#")[1]))).toEqual([1, 4, 5, 3, 2]);
  });
});

describe("what to handle first", () => {
  it("skips when the scope of a task is not clear", () => {
    const running = make("doing", { body: body("lib/cart/item.dart") });
    expect(reasons([running, make("ready", { body: body("lib/other/** (not `lib/other/x`)") })])).toEqual(["next.overlap"]);
  });
  it("skips when a dependency cannot be read", () => {
    expect(reasons([make("ready", { body: body("x", { depends: "the login task" }) })])).toEqual(["next.depends_unknown"]);
  });
  it("lists Blocked, then a full review queue, then fouls", () => {
    const fouled = make("doing", { prs: [rawPr({ commits: [commit("a", [check("FAILURE")]), commit("b", [check("FAILURE")])] })] });
    const queue = [1, 2, 3].map(() => make("doing", withPr([check("SUCCESS")])));
    const result = plan([fouled, ...queue, make("blocked", { blockedReason: "A or B?" }), make("ready", { number: 800 })]);
    expect(result.handleFirst.map((h) => h.reason.code)).toEqual(["next.blocked", "next.review_full", "next.fouls"]);
    expect(result).toMatchObject({ run: [], hold: { code: "next.review_full" }, skipped: [{ ref: "acme/shop-app#800" }] });
  });
  it("does not let a Blocked task stop other work", () => {
    const result = plan([make("blocked"), make("ready", {}, "orders-api")]);
    expect(result.handleFirst).toHaveLength(1);
    expect(result.run).toHaveLength(1);
  });
  it("counts approved but unmerged work in the review queue", () => {
    const approved = [1, 2, 3].map(() => make("doing", withPr([reviewStatus("SUCCESS")])));
    expect(plan([...approved, make("ready")]).hold?.code).toBe("next.review_full");
  });
  it("gives the same answer for the same input and leaves it unchanged", () => {
    const tasks = [make("ready"), make("doing"), make("blocked")];
    const before = structuredClone(tasks);
    expect(plan(tasks)).toEqual(plan(tasks));
    expect(tasks).toEqual(before);
  });
});
