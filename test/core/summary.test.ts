import { describe, expect, it } from "vitest";
import { closedSince, countsOf, needsOf, projectSummaries, standupOf, weekStart } from "../../src/core/summary.ts";
import type { SessionInfo } from "../../src/core/sessions.ts";
import type { RawContext, RawIssue, Task } from "../../src/core/types.ts";
import { at, check, commit, limits, projects, rawPr, reviewStatus, task } from "./raw.ts";

const pr = (...contexts: RawContext[]) => ({ prs: [rawPr({ commits: [commit("a1", contexts)] })] });
const make = (number: number, status: string, overrides: Partial<RawIssue> = {}): Task => task({ number, labels: [`cs:${status}`, "cs:s"], ...overrides });
const none = { memoryWaiting: 0, agentInput: [], sessions: [] };
const session = (key: string, overrides: Partial<SessionInfo>): SessionInfo => ({ key, name: "Sửa giỏ hàng", projectId: "shop-app", folder: "shop-app", status: "idle", waitingFor: null, problem: null, since: null, startedAt: null, branch: null, taskRef: null, command: null, ...overrides });

describe("weeks", () => {
  it("start on Monday, local time", () => {
    for (const day of [21, 24, 27]) expect(weekStart(new Date(2026, 11, day, 15))).toEqual(new Date(2026, 11, 21));
    expect(weekStart(new Date(2026, 11, 28, 0, 0, 1))).toEqual(new Date(2026, 11, 28));
  });
  it("load closed issues from seven days back or Monday, whichever is earlier", () => {
    const now = new Date(2026, 11, 24, 15);
    expect(closedSince(now)).toEqual(new Date(2026, 11, 17, 15));
  });
});

describe("numbers", () => {
  it("follow the definitions in 4.4", () => {
    const tasks = [make(1, "doing"), make(2, "doing", pr(check("FAILURE"))), make(3, "doing", pr(check("SUCCESS"))), make(4, "doing", pr(reviewStatus("SUCCESS"))), make(5, "blocked"), make(6, "ready")];
    expect(countsOf(tasks, new Date(at(10)))).toEqual({ running: 2, activeProjects: 1, reviewQueue: 2, doneThisWeek: 0 });
  });
  it("count work finished since Monday", () => {
    const now = new Date(2026, 11, 24, 12);
    const done = (n: number, day: number) => make(n, "doing", { state: "CLOSED", stateReason: "COMPLETED", closedAt: new Date(2026, 11, day, 9).toISOString() });
    expect(countsOf([done(1, 22), done(2, 20)], now).doneThisWeek).toBe(1);
  });
});

describe("needs you", () => {
  const now = new Date(at(100));
  const fouled = make(4, "doing", { prs: [rawPr({ commits: [commit("a", [check("FAILURE")]), commit("b", [check("FAILURE")])] })] });
  const tasks = [
    make(1, "doing", { labelEvents: [{ type: "added", label: "cs:doing", at: at(10) }] }),
    make(2, "doing", pr(check("SUCCESS"))),
    fouled,
    make(5, "doing", pr(check("SUCCESS"), reviewStatus("SUCCESS"))),
    make(6, "blocked", { blockedReason: "A or B?" }),
    make(7, "doing", { labelEvents: [{ type: "added", label: "cs:doing", at: at(95) }] }),
    make(8, "ready"),
  ];
  it("keeps the order and gives each line one action", () => {
    const needs = needsOf(tasks, limits, now, { ...none, memoryWaiting: 2, agentInput: ["acme/shop-app#7"] });
    expect(needs.map((n) => [n.kind, n.ref?.split("#")[1] ?? null, n.action])).toEqual([
      ["memory", null, "none"],
      ["blocked", "6", "reply"],
      ["agent_input", "7", "open_task"],
      ["merge", "5", "open_pr"],
      ["fouls", "4", "open_checks"],
      ["review", "2", "open_pr"],
      ["stale", "1", "open_task"],
    ]);
  });
  it("starts with sessions that cannot go on without the person", () => {
    const sessions = [session("a", { status: "waiting", waitingFor: "permission" }), session("b", { status: "stopped", problem: "rate_limit", name: null }), session("c", { status: "failed" }), session("d", { status: "lost" }), session("e", { status: "busy" }), session("f", {})];
    const needs = needsOf(tasks, limits, now, { ...none, sessions });
    expect(needs.slice(0, 5).map((n) => [n.kind, n.session, n.detail])).toEqual([
      ["session_waiting", "a", { code: "need.session.permission", params: { name: "Sửa giỏ hàng" } }],
      ["session_stopped", "b", { code: "need.session.rate_limit", params: { name: "shop-app" } }],
      ["session_stopped", "c", { code: "need.session.failed", params: { name: "Sửa giỏ hàng" } }],
      ["session_lost", "d", { code: "need.session.lost", params: { name: "Sửa giỏ hàng" } }],
      ["blocked", null, expect.anything()],
    ]);
  });
  it("lists a task once, under its first reason", () => {
    const draft = make(5, "doing", { prs: [rawPr({ isDraft: true, commits: [commit("a", [check("FAILURE")]), commit("b", [check("FAILURE")])] })] });
    expect(needsOf([draft], limits, now, none).map((n) => n.kind)).toEqual(["fouls"]);
    // The fouled task has also been waiting for longer than stale_hours.
    expect(needsOf([fouled], limits, now, none).map((n) => n.kind)).toEqual(["fouls"]);
  });
});

describe("standup", () => {
  it("separates needs, running, done and idle projects", () => {
    const now = new Date(at(100));
    const from = new Date(at(76));
    const tasks = [make(1, "blocked"), make(2, "doing", { labelEvents: [{ type: "added", label: "cs:doing", at: at(99) }] }), make(3, "doing", { state: "CLOSED", stateReason: "COMPLETED", closedAt: at(90) }), make(4, "doing", { state: "CLOSED", stateReason: "COMPLETED", closedAt: at(50) })];
    const standup = standupOf(tasks, needsOf(tasks, limits, now, none), projectSummaries(tasks, projects, now), from);
    expect(standup.needs.map((n) => n.ref)).toEqual(["acme/shop-app#1"]);
    expect(standup.running.map((t) => t.ref)).toEqual(["acme/shop-app#2"]);
    expect(standup.done.map((t) => t.ref)).toEqual(["acme/shop-app#3"]);
    expect(standup.idleProjects.map((p) => p.id)).toEqual(["orders-api", "landing-web"]);
  });
});
