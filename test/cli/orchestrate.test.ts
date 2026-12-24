import { existsSync, mkdtempSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Standup } from "../../src/core/summary.ts";
import { createWorld, sha, type World } from "../fixtures/world.ts";
import { courtside, json, start } from "./program.ts";

const REVIEWED = sha("31a");
const PR = "https://github.com/acme/shop-app/pull/131";
const run = (more: object = {}) => ({ id: "r1", prUrl: PR, targetSha: REVIEWED, status: "completed", verdict: "approved", body: "Đúng phạm vi.", ...more });
const agents = (latestRun: object | undefined, more: object = {}) => ({ sessions: [{ id: "s1", isTerminated: false, status: "review_pending", prs: [{ url: PR, number: 131 }] }], reviews: { s1: [{ prUrl: PR, prNumber: 131, latestRun, ...more }] } });
const results = (world: World) =>
  Object.values(world.read().repos).flatMap((r) => Object.values(r.issues)).flatMap((i) => i.prs ?? []).flatMap((p) => p.commits ?? []).flatMap((c) => (c.contexts ?? []).filter((x) => x.context === "courtside/review").map((x) => [c.oid, x.state]));
/** The fake `gh` logs every call, so no log means no call. */
const writes = (world: World): string[] => {
  const log = join(world.root, "gh.log");
  return existsSync(log) ? readFileSync(log, "utf8").split("\n").filter((line) => /"(POST|DELETE|PATCH|PUT)"/.test(line)) : [];
};

describe("courtside next", () => {
  interface Next {
    handleFirst: { ref: string | null; reason: { text: string } }[];
    run: { ref: string }[];
    skipped: { ref: string; reasons: { code: string; text: string }[] }[];
  }
  it("suggests the right tasks for the sample data", async () => {
    // Three tasks run already, in two projects. That leaves room for two more tasks in the same projects.
    const next = await json<Next>(createWorld({ limits: { running_tasks: 5, active_projects: 2 } }), "next");
    expect(next.handleFirst.map((h) => h.ref)).toEqual(["acme/orders-api#18", "acme/shop-app#57"]);
    expect(next.run.map((r) => r.ref)).toEqual(["acme/shop-app#45", "acme/orders-api#20"]);
    expect(next.skipped.map((s) => [s.ref, s.reasons.map((r) => r.code)])).toEqual([
      ["acme/landing-web#27", ["next.running_full", "next.projects_full"]],
      ["acme/shop-app#46", ["next.running_full"]],
    ]);
  });
  it("prints readable text, writes nothing, and repeats itself exactly", async () => {
    const world = createWorld();
    const first = await courtside(world, "next");
    expect(first.code).toBe(0);
    expect(first.out).toContain("Xử lý trước đã:\n  - acme/orders-api#18 · Blocked: Ai chịu phí");
    expect(first.out).toContain("Không có task nào chạy được lúc này.");
    expect((await courtside(world, "next")).out).toBe(first.out);
    expect(writes(world)).toEqual([]);
  });
  it("says that a repo is missing from the answer", async () => {
    const world = createWorld();
    world.write((s) => (s.failing = { "acme/blog-engine": "gh: Not Found (HTTP 404)" }));
    const result = await courtside(world, "next", "--json");
    expect(result.code).toBe(1);
    expect(JSON.parse(result.out)).toMatchObject({ errors: [{ repo: "acme/blog-engine" }] });
  });
});

describe("courtside sync", () => {
  it("copies a finished review to the reviewed commit, and does nothing the second time", async () => {
    const world = createWorld({ ao: true, agents: agents(run()) });
    const before = results(world);
    expect((await courtside(world, "sync")).out).toContain("acme/shop-app");
    expect(results(world)).toEqual(expect.arrayContaining([...before, [REVIEWED, "SUCCESS"]]));
    const after = world.read();
    const written = writes(world).length;
    expect(written).toBe(1);
    const again = await courtside(world, "sync");
    expect(again).toMatchObject({ code: 0, out: "Không có kết quả review mới.\n" });
    expect(world.read()).toEqual(after);
    expect(writes(world)).toHaveLength(written);
    expect(await json(world, "tasks")).toMatchObject({ tasks: expect.arrayContaining([expect.objectContaining({ number: 31, zone: "rim" })]) as unknown });
  });
  it("copies a request for changes", async () => {
    const world = createWorld({ ao: true, agents: agents(run({ verdict: "changes_requested" })) });
    await courtside(world, "sync");
    expect(results(world)).toContainEqual([REVIEWED, "FAILURE"]);
  });
  it.each<[string, object | undefined, object?]>([
    ["no review yet", undefined],
    ["a review that still runs", run({ status: "running", verdict: "" })],
    ["a commit that is being reviewed again", run({ status: "running", verdict: "" }), { previousRun: run() }],
    ["a failed review", run({ status: "failed" })],
    ["an unknown verdict", run({ verdict: "maybe" })],
    ["a repo that is not in the config", run({ prUrl: "https://github.com/someone/else/pull/1" })],
    ["a link that is not GitHub", run({ prUrl: "https://github.com.evil.example/acme/shop-app/pull/131" })],
    ["a commit that is not a full hash", run({ targetSha: "../../issues/1" })],
    ["missing fields", {}],
  ])("writes nothing for %s", async (_name, latest, more) => {
    const world = createWorld({ ao: true, agents: agents(latest, more) });
    expect((await courtside(world, "sync")).code).toBe(0);
    expect(writes(world)).toEqual([]);
  });
  it("never replaces a result that is already there", async () => {
    const pull = "https://github.com/acme/orders-api/pull/116";
    const world = createWorld({ ao: true, agents: { sessions: [{ id: "s1", prs: [{ url: pull }] }], reviews: { s1: [{ prUrl: pull, latestRun: run({ prUrl: pull, targetSha: sha("16a"), verdict: "changes_requested" }) }] } } });
    await courtside(world, "sync");
    expect(writes(world)).toEqual([]);
  });
  it("goes on when one session cannot be read, and reports it", async () => {
    const good = agents(run());
    const world = createWorld({ ao: true, agents: { sessions: [{ id: "bad", prs: [{ url: PR }] }, ...good.sessions], reviews: { ...good.reviews, bad: "fail" } } });
    const result = await courtside(world, "sync");
    expect(result.code).toBe(1);
    expect(result.err).toContain("session bad not found");
    expect(results(world)).toContainEqual([REVIEWED, "SUCCESS"]);
  });
  it("explains when the connection is off, AO is stopped, missing, or answers nonsense", async () => {
    const off = await courtside(createWorld({ agents: agents(run()) }), "sync");
    expect([off.code, off.err]).toEqual([1, expect.stringContaining("ao.enabled")]);
    const stopped = await courtside(createWorld({ ao: true }), "sync");
    expect([stopped.code, stopped.err]).toEqual([1, expect.stringContaining("AO daemon is not running")]);
    const nonsense = await courtside(createWorld({ ao: true, agents: { raw: "<html>" } }), "sync");
    expect([nonsense.code, nonsense.err]).toEqual([1, expect.stringContaining("ao session ls")]);
    const bin = mkdtempSync(join(tmpdir(), "courtside-bin-"));
    symlinkSync(resolve("test/fixtures/bin/gh"), join(bin, "gh"));
    const missing = await start(createWorld({ ao: true }), ["sync"], { env: { PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter) } }).done;
    expect([missing.code, missing.err]).toEqual([1, expect.stringContaining("Không tìm thấy lệnh ao")]);
  });
});

describe("reading with AO turned on", () => {
  it("puts an agent that waits right after Blocked, and never writes", async () => {
    const sessions = [{ id: "s1", status: "needs_input", issueId: "acme/shop-app#42", harness: "claude-code" }];
    const world = createWorld({ ao: true, agents: { ...agents(run()), sessions: [...sessions, ...agents(run()).sessions] } });
    const standup = await json<Standup>(world, "standup");
    expect(standup.needs.map((n) => n.kind)).toEqual(["blocked", "agent_input", "merge", "fouls", "review"]);
    await courtside(world, "next");
    await courtside(world, "tasks");
    expect(writes(world)).toEqual([]);
  });
  it.each([["stopped", undefined], ["talking nonsense", { raw: "[1, null, {}" }], ["using other shapes", { sessions: [null, 3, { id: 4 }, { id: "x", prs: "none", activity: [] }] }]])("works as usual when AO is %s", async (_name, state) => {
    const plain = await json<Standup>(createWorld(), "standup");
    const standup = await json<Standup>(createWorld({ ao: true, ...(state && { agents: state }) }), "standup");
    expect(standup.needs.map((n) => n.ref)).toEqual(plain.needs.map((n) => n.ref));
  });
});
