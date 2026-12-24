import { describe, expect, it } from "vitest";
import { agentsOf, taskOf, type AgentSession } from "../../src/core/agents.ts";
import { rawPr, task } from "./raw.ts";

const session = (more: Partial<AgentSession>): AgentSession => ({ id: "s1", projectId: "", issueId: "", harness: "claude-code", status: "working", branch: "", prUrls: [], lastActivity: null, ...more });
const pr = rawPr({ number: 100, headRef: "task-1", url: "https://github.com/acme/shop-app/pull/100" });
const one = task({ number: 1, labels: ["cs:doing"], prs: [pr] });
const two = task({ number: 2, labels: ["cs:doing"] });
const elsewhere = task({ number: 2, repo: "acme/orders-api", labels: ["cs:doing"] }, 2, "orders-api");
const all = [one, two, elsewhere];

describe("which task a session works on", () => {
  it.each([
    ["the pull request", { prUrls: ["https://github.com/Acme/shop-app/pull/100/"], issueId: "acme/shop-app#2" }, one],
    ["the branch", { branch: "task-1", issueId: "acme/shop-app#2" }, one],
    ["a full issue reference", { issueId: "acme/orders-api#2" }, elsewhere],
    ["an issue link", { issueId: "https://github.com/acme/shop-app/issues/2" }, two],
    ["a number and the project", { issueId: "2", projectId: "orders-api" }, elsewhere],
    ["a number alone", { issueId: "#2" }, undefined],
    ["an issue of another tracker", { issueId: "ABC-2" }, undefined],
    ["nothing", {}, undefined],
  ])("goes by %s", (_name, more, expected) => expect(taskOf(session(more), all)?.ref).toBe(expected?.ref));

  it("does not guess when two pull requests share a branch name", () => {
    const twin = task({ number: 9, repo: "acme/orders-api", labels: ["cs:doing"], prs: [rawPr({ headRef: "task-1", url: "https://github.com/acme/orders-api/pull/100" })] }, 2, "orders-api");
    expect(taskOf(session({ branch: "task-1" }), [one, twin])).toBeUndefined();
  });
});

describe("news about agents", () => {
  it("prefers the session that waits, then the most recent one", () => {
    const issueId = "acme/shop-app#2";
    const old = session({ id: "old", issueId, harness: "codex", lastActivity: "2026-01-01T00:00:00.000Z" });
    const recent = session({ id: "new", issueId, lastActivity: "2026-01-02T00:00:00.000Z" });
    expect(agentsOf([old, recent], all)).toEqual({ byTask: { [two.ref]: { name: "claude-code", status: "working", lastActivity: recent.lastActivity } }, needInput: [] });
    expect(agentsOf([{ ...old, status: "needs_input" }, recent], all)).toMatchObject({ byTask: { [two.ref]: { name: "codex" } }, needInput: [two.ref] });
  });
});
