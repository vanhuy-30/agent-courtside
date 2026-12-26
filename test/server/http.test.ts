import { connect } from "node:net";
import { allowed, codeOf, loaded, open, running, token, type Answer } from "./server.ts";
import { describe, expect, it } from "vitest";
import type { BoardState, SessionNews, SetupState } from "../../src/core/api.ts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { start, until, wait } from "../cli/program.ts";
import { ago, sessionId, sha } from "../fixtures/world.ts";

const MOVE = "/api/tasks/acme/shop-app/45/status";

describe("who may talk to the server", () => {
  it("listens on 127.0.0.1 only", async () => {
    const { port } = await open();
    const reachable = (host: string) =>
      new Promise<boolean>((resolve) => {
        const socket = connect({ host, port }, () => (socket.destroy(), resolve(true)));
        socket.on("error", () => resolve(false));
      });
    expect(await reachable("127.0.0.1")).toBe(true);
    expect(await reachable("::1")).toBe(false);
  });
  it.each(["evil.example", "127.0.0.1", "127.0.0.1:1", "localhost.evil.example"])("refuses the Host %s for reading and writing", async (Host) => {
    const server = await open();
    for (const path of ["/", "/api/state"]) expect(await server.send("GET", path, { Host })).toMatchObject({ status: 403 });
    expect((await server.send("POST", "/api/refresh", { ...(await allowed(server)), Host }, {})).status).toBe(403);
  });
  it("accepts localhost as a name", async () => {
    const server = await open();
    expect((await server.send("GET", "/api/state", { Host: `localhost:${server.port}` })).status).toBe(200);
  });
  it("refuses a write from another origin, without an origin, and without the token", async () => {
    const server = await open();
    const good = await allowed(server);
    const before = server.world.read();
    const attempts: [Record<string, string>, string][] = [
      [{ ...good, Origin: "http://evil.example" }, "error.origin"],
      [{ ...good, Origin: "null" }, "error.origin"],
      [{ ...good, Origin: `http://127.0.0.1:${server.port + 1}` }, "error.origin"],
      [{ "x-courtside-token": good["x-courtside-token"] ?? "" }, "error.origin"],
      [{ Origin: good["Origin"] ?? "" }, "error.token"],
      [{ ...good, "x-courtside-token": "wrong" }, "error.token"],
    ];
    for (const path of [MOVE, "/api/tasks/acme/shop-app/45/priority", "/api/refresh"]) {
      for (const [headers, code] of attempts) {
        const answer = await server.send("POST", path, headers, { status: "backlog", priority: "p2" });
        expect([answer.status, codeOf(answer)]).toEqual([403, code]);
      }
    }
    expect(server.world.read()).toEqual(before);
  });
  it("uses a new token each time it starts", async () => {
    const [a, b] = [await open(), await open()];
    expect(await token(a)).not.toBe(await token(b));
    expect(await token(a)).toMatch(/^[\w-]{43}$/);
  });
  it("sends headers that keep the page locked down and no cross-origin permission", async () => {
    const { headers } = await (await open()).send("GET", "/api/state");
    expect(headers["content-security-policy"]).toContain("default-src 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("serves nothing outside its own files", async () => {
    const server = await open();
    for (const path of ["/../courtside.mjs", "/%2e%2e/courtside.mjs", "/assets/../../courtside.mjs", "/etc/passwd"]) expect((await server.send("GET", path)).status).toBe(404);
  });
});

describe("writing", () => {
  it("moves a task, stores the reason and answers with the new state", async () => {
    const server = await open();
    await loaded(server);
    const answer = await server.send("POST", MOVE, await allowed(server), { status: "blocked", reason: "Chọn A hay B?" });
    expect(answer.status).toBe(200);
    expect((JSON.parse(answer.text) as BoardState).tasks.find((t) => t.number === 45)).toMatchObject({ status: "blocked", blockedReason: "Chọn A hay B?" });
    expect(server.world.read().repos["acme/shop-app"]?.issues[45]?.labels).toContain("cs:blocked");
  });
  it("changes the priority", async () => {
    const server = await open();
    const answer = await server.send("POST", "/api/tasks/acme/shop-app/45/priority", await allowed(server), { priority: "p2" });
    expect(answer.status).toBe(200);
    expect(server.world.read().repos["acme/shop-app"]?.issues[45]?.labels.filter((l) => /^cs:p\d$/.test(l))).toEqual(["cs:p2"]);
  });
  it.each([
    ["a repo outside the config", "/api/tasks/other/repo/1/status", { status: "ready" }, 403],
    ["a status the UI may not set", MOVE, { status: "doing" }, 400],
    ["Blocked without a reason", MOVE, { status: "blocked" }, 400],
    ["a priority that does not exist", "/api/tasks/acme/shop-app/45/priority", { priority: "p9" }, 400],
    ["a task that does not qualify", "/api/tasks/acme/blog-engine/8/status", { status: "ready" }, 409],
    ["a body that is not an object", MOVE, [], 400],
    ["a body that is too large", MOVE, { status: "blocked", reason: "x".repeat(70_000) }, 413],
    ["an unknown path", "/api/tasks/acme/shop-app/45/title", {}, 404],
  ])("refuses %s", async (_name, path, body, status) => {
    const server = await open();
    const before = server.world.read();
    expect((await server.send("POST", path, await allowed(server), body)).status).toBe(status);
    expect(server.world.read()).toEqual(before);
  });
  it("only accepts JSON", async () => {
    const server = await open();
    expect((await server.send("POST", MOVE, { ...(await allowed(server)), "Content-Type": "text/plain" }, { status: "backlog" })).status).toBe(415);
  });
  it("only lets GET and POST through", async () => {
    expect((await (await open()).send("DELETE", MOVE)).status).toBe(405);
  });
});

describe("state", () => {
  it("answers at once and fills in the board after the first load", async () => {
    const server = await open();
    expect(await server.state()).toMatchObject({ kind: "board", updatedAt: null, tasks: [] });
    await loaded(server);
    const state = await server.state();
    expect(state).toMatchObject({ counts: { running: 3, activeProjects: 2, reviewQueue: 2, doneThisWeek: expect.any(Number) as number }, problem: null, repoProblems: [], refreshSeconds: 60 });
    expect(JSON.stringify(state)).not.toContain(server.world.root);
  });
  it("keeps old data when the network goes away", async () => {
    const server = await open();
    await loaded(server);
    const before = await server.state();
    server.world.write((s) => (s.offline = true));
    await server.send("POST", "/api/refresh", await allowed(server), {});
    const after = await server.state();
    expect(after.problem?.code).toBe("error.network");
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(after.tasks).toHaveLength(before.tasks.length);
  });
  it("shows the other repos when one fails", async () => {
    const server = await open();
    server.world.write((s) => (s.failing = { "acme/orders-api": "gh: Not Found (HTTP 404)" }));
    await loaded(server);
    expect(await server.state()).toMatchObject({ problem: null, repoProblems: [{ repo: "acme/orders-api", dataFrom: null }] });
  });
  it("slows down when the GitHub quota is low", async () => {
    const server = await open();
    server.world.write((s) => (s.remaining = 900));
    await loaded(server);
    expect((await server.state()).refreshSeconds).toBe(300);
  });
  it("guides through setup and picks up the config once it exists", async () => {
    const server = await open({ config: null });
    const setup = JSON.parse((await server.send("GET", "/api/state")).text) as SetupState;
    expect(setup).toMatchObject({ kind: "setup", error: null });
    expect(setup.command).toMatch(/courtside\.mjs" setup$/);
    writeFileSync(join(server.world.home, "config.yaml"), "limits: 3\n");
    expect(JSON.parse((await server.send("GET", "/api/state")).text)).toMatchObject({ kind: "setup", error: { detail: { code: "error.bad_config" } } });
  });
  it("shows who runs a heavy job without giving away folders", async () => {
    const server = await open();
    const job = start(server.world, ["run", "--ignore-memory", "--", process.execPath, "-e", "setTimeout(()=>{},20000)"], { cwd: server.world.projectPath("shop-app") });
    running.push(() => job.child.kill("SIGTERM"));
    await until(async () => (await server.state()).heavy.running.length === 1, "the job");
    expect((await server.state()).heavy.running[0]).toMatchObject({ where: "SHOP", reason: "running" });
  });
  it("does not ask GitHub while nobody is looking", async () => {
    const server = await open();
    await wait(2500);
    expect(await server.send("GET", "/api/state")).toMatchObject({ status: 200 });
    // The first load begins with the first viewer, not with the server.
    expect((await server.state()).updatedAt).toBeNull();
  });
});

it("says so when the port is taken", async () => {
  const server = await open();
  const second = await start(server.world, ["ui", "--no-open", "--port", String(server.port)]).done;
  expect(second.code).toBe(1);
  expect(second.err).toContain(String(server.port));
});

describe("two writes close together", () => {
  it("both answer with their own result", async () => {
    const server = await open();
    await loaded(server);
    server.world.write((s) => (s.delayMs = 150));
    const headers = await allowed(server);
    const move = (number: number) => server.send("POST", `/api/tasks/acme/shop-app/${number}/status`, headers, { status: "backlog" });
    const first = move(45);
    await wait(250);
    const answers = await Promise.all([first, move(46)]);
    const status = (answer: Answer | undefined, number: number) => (JSON.parse(answer?.text ?? "{}") as BoardState).tasks.find((t) => t.number === number)?.status;
    expect([status(answers[0], 45), status(answers[1], 45), status(answers[1], 46)]).toEqual(["backlog", "backlog", "backlog"]);
  });
});

describe("right after setup", () => {
  it("says that there are no projects instead of loading forever", async () => {
    const server = await open({ state: { repos: {} } });
    expect(await server.state()).toMatchObject({ kind: "setup", step: "projects", error: null, configPath: join(server.world.home, "config.yaml") });
  });
});

describe("with agent-orchestrator", () => {
  const PR = "https://github.com/acme/shop-app/pull/131";
  const agents = {
    sessions: [
      { id: "s1", harness: "claude-code", status: "review_pending", prs: [{ url: PR }], activity: { state: "idle", lastActivityAt: ago(3) } },
      { id: "s2", harness: "codex", status: "needs_input", issueId: "acme/shop-app#42", activity: { state: "waiting_input", lastActivityAt: "0001-01-01T00:00:00Z" } },
    ],
    reviews: { s1: [{ prUrl: PR, latestRun: { prUrl: PR, targetSha: sha("31a"), status: "completed", verdict: "approved", body: "" } }] },
  };
  it("copies the review after a refresh and shows the agents", async () => {
    const server = await open({ ao: true, agents });
    await loaded(server);
    const state = await server.state();
    expect(state.tasks.find((t) => t.number === 31)?.zone).toBe("rim");
    expect(state.agents["acme/shop-app#31"]).toMatchObject({ name: "claude-code", status: "review_pending" });
    expect(state.agents["acme/shop-app#42"]).toEqual({ name: "codex", status: "needs_input", lastActivity: null });
    expect(state.needs.map((n) => n.kind).slice(0, 2)).toEqual(["blocked", "agent_input"]);
    expect(state.agentsProblem).toBeNull();
  });
  it("only loses the agents when AO stops", async () => {
    const server = await open({ ao: true });
    await loaded(server);
    const state = await server.state();
    expect(state).toMatchObject({ agents: {}, agentsProblem: { code: "error.ao_failed" }, repoProblems: [] });
    expect(state.tasks.length).toBeGreaterThan(5);
  });
  it("does not call AO at all while it is off", async () => {
    const server = await open({ agents });
    await loaded(server);
    expect(await server.state()).toMatchObject({ agents: {}, agentsProblem: null });
  });
});

describe("sessions", () => {
  const waiting = (path: (id: string) => string) => [
    { sessionId: sessionId(1), name: "Sửa giỏ hàng", cwd: path("shop-app"), status: "waiting", waitingFor: "input needed" },
    { sessionId: sessionId(2), name: "Ghi chú", cwd: "/work/other", status: "idle" },
  ];
  it("come with the board, also those of other projects, and the waiting one leads the needs", async () => {
    const server = await open({ sessions: waiting });
    await loaded(server);
    await until(async () => (await server.state()).sessions.length > 0, "the sessions");
    const state = await server.state();
    expect(state.sessions.map((s) => [s.name, s.projectId, s.status])).toEqual([["Sửa giỏ hàng", "shop-app", "waiting"], ["Ghi chú", null, "idle"]]);
    expect(state.needs[0]).toMatchObject({ kind: "session_waiting", session: sessionId(1) });
    expect(state.sessionsProblem).toBeNull();
  });
  it("can be asked for alone, which does not call GitHub", async () => {
    const server = await open({ sessions: waiting });
    await loaded(server);
    const calls = () => readFileSync(join(server.world.root, "gh.log"), "utf8").length;
    const before = calls();
    const answer = await server.send("GET", "/api/sessions");
    expect((JSON.parse(answer.text) as SessionNews).sessions).toHaveLength(2);
    expect(calls()).toBe(before);
  });
  it("follow a change within a few seconds", async () => {
    const server = await open({ sessions: waiting });
    await loaded(server);
    server.world.sessions([]);
    await until(async () => (await server.state()).sessions.length === 0, "the empty list", 15_000);
  });
  it("forget an error once the person has seen it, but only for this page", async () => {
    const server = await open({ sessions: (path) => [{ sessionId: sessionId(1), name: "A", cwd: path("shop-app"), status: "idle" }] });
    const note = join(server.world.home, "stops", `${sessionId(1)}.json`);
    mkdirSync(join(server.world.home, "stops"));
    writeFileSync(note, JSON.stringify({ error: "rate_limit", at: Date.now() }));
    await until(async () => (await server.state()).sessions[0]?.status === "stopped", "the note", 15_000);
    const path = `/api/sessions/${sessionId(1)}/dismiss`;
    expect((await server.send("POST", path, {}, {})).status).toBe(403);
    expect((await server.send("POST", "/api/sessions/..%2F..%2Fconfig/dismiss", await allowed(server), {})).status).toBe(404);
    const answer = await server.send("POST", path, await allowed(server), {});
    expect((JSON.parse(answer.text) as BoardState).sessions[0]?.status).toBe("idle");
    expect(existsSync(note)).toBe(false);
  });
  it("keep the board alive when Claude Code cannot be read", async () => {
    const server = await open();
    await loaded(server);
    server.world.sessions("<html>");
    await until(async () => (await server.state()).sessionsProblem?.code === "error.claude_failed", "the problem", 15_000);
    expect((await server.state()).tasks.length).toBeGreaterThan(0);
    // An empty list would look as if every waiting session had been answered.
    expect((JSON.parse((await server.send("GET", "/api/sessions")).text) as SessionNews).sessions).toBeNull();
  });
});
