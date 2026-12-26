import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BoardState } from "../../src/core/api.ts";
import type { Launch } from "../../src/core/history.ts";
import { until } from "../cli/program.ts";
import { ago, issue, mockupState, sessionId, type FakeIssue, type FakeSession, type FakeState } from "../fixtures/world.ts";
import { allowed, codeOf, loaded, open, type Server } from "./server.ts";

const PROMPT = "acme/shop-app#46: Chế độ tối\n--model haiku; $(touch /tmp/x)";
const request = (over: Record<string, unknown> = {}) => ({ source: { kind: "task", ref: "acme/shop-app#46" }, projectId: "shop-app", name: "SHOP#46 Chế độ tối", model: "sonnet", effort: "medium", kind: "feature", size: "s", risky: false, prompt: PROMPT, force: false, ...over });
const launch = async (server: Server, over: Record<string, unknown> = {}) => server.send("POST", "/api/launch", await allowed(server), request(over));
const labels = (server: Server, number = 46): string[] => (server.world.read().repos["acme/shop-app"]?.issues[number] as FakeIssue).labels;
const notes = (server: Server): Launch[] => JSON.parse(readFileSync(join(server.world.home, "launches.json"), "utf8")) as Launch[];
const quiet = (): FakeState => ({ repos: { "acme/shop-app": { issues: { 46: issue(46, "Chế độ tối", "ready", 90) } } } });

describe("opening a session that a person approved", () => {
  it("starts Claude Code in the project, with exactly the approved text", async () => {
    const server = await open({ state: quiet() });
    const answer = await launch(server);
    expect(answer.status).toBe(200);
    const [call] = server.world.launches();
    expect(call?.args).toEqual(["--bg", "--name=SHOP#46 Chế độ tối", "--model=sonnet", "--effort=medium", "--", PROMPT]);
    expect(call?.cwd).toBe(realpathSync(server.world.projectPath("shop-app")));
    expect(labels(server)).toContain("cs:doing");
    const state = JSON.parse(answer.text) as BoardState;
    expect(state.launches[0]).toMatchObject({ key: "acme/shop-app#46", session: "aaaa0001", model: "sonnet" });
    await until(async () => (await server.state()).sessions.some((s) => s.taskRef === "acme/shop-app#46"), "the new session");
  });
  it("leaves the choice to Claude Code when nothing is picked", async () => {
    const server = await open({ state: quiet() });
    await launch(server, { model: "default", effort: "default" });
    expect(server.world.launches()[0]?.args.slice(0, 3)).toEqual(["--bg", "--name=SHOP#46 Chế độ tối", "--"]);
  });
  it("notes what it opened, without the text", async () => {
    const server = await open({ state: quiet() });
    await launch(server);
    const file = readFileSync(join(server.world.home, "launches.json"), "utf8");
    expect(file).not.toContain("Chế độ");
    expect(notes(server)).toMatchObject([{ projectId: "shop-app", kind: "feature", size: "s", risky: false, effort: "medium", fouls: null, done: false }]);
  });
  it("works for a sentence and for a task of another tool, without touching GitHub", async () => {
    const server = await open({ state: quiet() });
    expect((await launch(server, { source: { kind: "goal" } })).status).toBe(200);
    expect((await launch(server, { source: { kind: "source", sourceId: "tracker", id: "A-1" }, force: true })).status).toBe(200);
    expect(labels(server)).toContain("cs:ready");
    expect(notes(server).map((n) => n.key)).toEqual([null, "source:tracker/A-1"]);
  });
});

describe("when it cannot or should not open", () => {
  it("explains an untrusted folder, and puts the task back", async () => {
    const server = await open({ state: quiet() });
    server.world.launching({ mode: "untrusted" });
    const answer = await launch(server);
    expect([answer.status, codeOf(answer)]).toEqual([502, "error.not_trusted"]);
    expect(answer.text).toContain(server.world.projectPath("shop-app"));
    expect(labels(server)).toContain("cs:ready");
    expect(labels(server)).not.toContain("cs:doing");
  });
  it("passes on another reason", async () => {
    const server = await open({ state: quiet() });
    server.world.launching({ mode: "broken" });
    const answer = await launch(server);
    expect(codeOf(answer)).toBe("error.launch_failed");
    expect(answer.text).toContain("Something broke");
  });
  it("asks again when too many sessions are at work, whatever they work on", async () => {
    const busy = (n: number, status: string): FakeSession => ({ sessionId: sessionId(n), name: `s${n}`, cwd: "/work/x", status, startedAt: Date.parse(ago(5)) });
    const server = await open({ state: quiet(), limits: { running_tasks: 2 }, sessions: () => [busy(1, "busy"), busy(2, "waiting"), busy(3, "idle")] });
    const answer = await launch(server);
    expect([answer.status, codeOf(answer)]).toEqual([409, "error.over_limit"]);
    expect(server.world.launches()).toEqual([]);
    expect(labels(server)).toContain("cs:ready");
    expect((await launch(server, { force: true })).status).toBe(200);
  });
  it("keeps the rules of the board, also when forced", async () => {
    const state = mockupState();
    const stranger = issue(70, "Từ người lạ", "ready", 10, { authorAssociation: "NONE" });
    const vague = issue(71, "Mơ hồ", "backlog", 10, { size: "m", body: "Làm cho tốt hơn" });
    state.repos["acme/shop-app"] = { issues: { 70: stranger, 71: vague } };
    const server = await open({ state });
    for (const number of [70, 71]) {
      const answer = await launch(server, { source: { kind: "task", ref: `acme/shop-app#${number}` }, force: true });
      expect([answer.status, codeOf(answer)]).toEqual([409, "error.not_ready"]);
    }
    expect(server.world.launches()).toEqual([]);
  });
  it("opens one session when the button is pressed twice", async () => {
    const server = await open({ state: quiet() });
    server.world.launching({ delayMs: 400 });
    const answers = await Promise.all([launch(server), launch(server)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    expect(server.world.launches()).toHaveLength(1);
  });
  it.each([
    { model: "gpt" },
    { effort: "--dangerously-skip-permissions" },
    { prompt: "  " },
    { prompt: "x".repeat(100_001) },
    { name: "a\nb" },
    { name: "" },
    { source: { kind: "task", ref: 5 } },
    { source: { kind: "else" } },
    { kind: "party" },
    { size: "xl" },
    { projectId: "shop-app", source: { kind: "task", ref: "acme/orders-api#19" } },
  ])("refuses %o", async (over) => {
    const server = await open({ state: { repos: { ...quiet().repos, "acme/orders-api": { issues: { 19: issue(19, "Khác", "ready", 5) } } } } });
    expect((await launch(server, over)).status).toBe(400);
    expect(server.world.launches()).toEqual([]);
  });
  it("needs the token, and a project of the config", async () => {
    const server = await open({ state: quiet() });
    expect((await server.send("POST", "/api/launch", {}, request())).status).toBe(403);
    expect((await launch(server, { projectId: "nope", source: { kind: "goal" } })).status).toBe(400);
  });
  it("does nothing while sessions are turned off", async () => {
    const server = await open({ state: quiet(), sessionConfig: { enabled: false } });
    expect(codeOf(await launch(server))).toBe("error.sessions_off");
  });
});

describe("results", () => {
  it("follow the task until it is done, and feed the next suggestion", async () => {
    const note = (n: number): Launch => ({ at: ago(500 - n), projectId: "shop-app", key: `acme/shop-app#${n}`, session: null, kind: "feature", size: "s", risky: false, model: "sonnet", effort: "medium", fouls: 0, done: false });
    const state = quiet();
    state.repos["acme/shop-app"] = { issues: { 39: issue(39, "Xong", "doing", 300, { state: "CLOSED", stateReason: "COMPLETED", closedAt: ago(5) }) } };
    const server = await open({ state });
    writeFileSync(join(server.world.home, "launches.json"), JSON.stringify([note(39)]));
    await loaded(server);
    await until(async () => (await server.state()).history.length > 0, "the result");
    expect((await server.state()).history).toEqual([{ size: "s", risky: false, model: "sonnet", done: 1, clean: 1 }]);
  });
  it("survive a broken file", async () => {
    const server = await open({ state: quiet() });
    writeFileSync(join(server.world.home, "launches.json"), "{oops");
    expect((await launch(server)).status).toBe(200);
  });
});

describe("tasks from another tool", () => {
  it("are on the board, and their failure costs nothing else", async () => {
    const server = await open({ state: quiet(), source: [{ id: "A-1", title: "Đổi màu", project: "shop-app" }, { nope: 1 }] });
    await until(async () => (await server.state()).sources[0]?.tasks.length === 1, "the connector");
    expect((await server.state()).sources[0]).toMatchObject({ id: "tracker", name: "Tracker", skipped: 1, problem: null, tasks: [{ id: "A-1", projectId: "shop-app" }] });
    server.world.source(null);
    await server.send("POST", "/api/refresh", await allowed(server), {});
    await until(async () => (await server.state()).sources[0]?.problem !== null, "the failure");
    const after = await server.state();
    expect(after.sources[0]?.problem).toMatchObject({ code: "error.source_failed", params: { detail: "tracker: 401 Unauthorized" } });
    expect(after.sources[0]?.tasks).toHaveLength(1);
    expect(after.tasks).toHaveLength(1);
  });
});
