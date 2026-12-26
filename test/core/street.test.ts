import { describe, expect, it } from "vitest";
import type { BoardState } from "../../src/core/api.ts";
import type { SessionInfo } from "../../src/core/sessions.ts";
import { newsOf, peopleOf, streetOf } from "../../src/core/street.ts";
import type { PrInfo, PullInfo, Task } from "../../src/core/types.ts";

const NOW = "2026-01-10T10:00:00.000Z";
const hoursAgo = (h: number): string => new Date(Date.parse(NOW) - h * 3_600_000).toISOString();

const pr = (more: Partial<PrInfo> = {}): PrInfo => ({ number: 100, repo: "acme/shop", title: "A pull request", isDraft: false, ci: "pass", review: "none", fouls: 0, fouledOut: false, headRef: "b", ...more }) as PrInfo;
const task = (number: number, more: Partial<Task> = {}): Task => {
  const status = more.status ?? "doing";
  return { ref: `acme/shop#${number}`, projectId: "shop", number, title: `Task ${number}`, status, zone: status === "doing" ? "perimeter" : null, since: hoursAgo(1), pr: null, ...more } as Task;
};
const session = (key: string, more: Partial<SessionInfo> = {}): SessionInfo => ({ key, name: `Session ${key}`, projectId: "shop", folder: "shop", status: "busy", waitingFor: null, problem: null, since: null, startedAt: null, branch: null, taskRef: null, command: null, ...more });
const project = (id: string, more = {}) => ({ id, name: id.toUpperCase(), code: id.toUpperCase(), active: true, ...more });
const board = (more: Partial<Record<keyof BoardState, unknown>> = {}): BoardState =>
  ({ kind: "board", updatedAt: NOW, projects: [project("shop"), project("blog")], tasks: [], pulls: [], needs: [], bench: [], sessions: [], clashes: [], sources: [], heavy: { capacity: 1, running: [], waiting: [] }, ...more }) as unknown as BoardState;
const pull = (number: number, more: Partial<PrInfo> = {}): PullInfo => ({ projectId: "shop", pr: pr({ number, ...more }), author: "ann", updatedAt: NOW });

const only = (state: BoardState) => {
  const people = peopleOf(state);
  expect(people).toHaveLength(1);
  return people[0];
};

describe("who is where", () => {
  it("puts a session where its state says", () => {
    const place = (more: Partial<SessionInfo>) => only(board({ sessions: [session("a", more)] }));
    expect(place({ status: "busy" })).toMatchObject({ place: "desk", live: true, label: null, session: "a" });
    expect(place({ status: "waiting", waitingFor: "permission" })).toMatchObject({ place: "kerb", label: { code: "street.permission" } });
    expect(place({ status: "waiting", waitingFor: "input" })).toMatchObject({ place: "kerb", label: { code: "street.input" } });
    expect(place({ status: "waiting", waitingFor: "dialog" })).toMatchObject({ place: "kerb", label: { code: "street.waiting" } });
    expect(place({ status: "stopped" })).toMatchObject({ place: "kerb", label: { code: "street.stopped" } });
    expect(place({ status: "failed" })).toMatchObject({ place: "kerb", label: { code: "street.stopped" } });
    expect(place({ status: "lost" })).toMatchObject({ place: "nap", label: { code: "street.lost" } });
    expect(place({ status: "idle" })).toMatchObject({ place: "rest", merged: false });
  });
  it("puts a task without a session where GitHub says", () => {
    const place = (t: Task) => only(board({ tasks: [t] }));
    expect(place(task(1))).toMatchObject({ id: "acme/shop#1", place: "desk", live: false, number: 1, step: 0 });
    expect(place(task(1, { status: "review", zone: "mid", pr: pr({ ci: "fail", fouls: 1 }) }))).toMatchObject({ place: "desk", step: 1, label: { code: "street.failing" } });
    expect(place(task(1, { status: "review", zone: "mid", pr: pr({ ci: "pending" }) }))).toMatchObject({ place: "desk", step: 1, label: null });
    expect(place(task(1, { status: "review", zone: "mid", pr: pr({ review: "changes" }) }))).toMatchObject({ place: "desk", label: { code: "street.failing" } });
    expect(place(task(1, { status: "review", zone: "mid", pr: pr({ ci: "fail", fouls: 2, fouledOut: true }) }))).toMatchObject({ place: "kerb", label: { code: "street.fouls", params: { count: 2 } } });
    expect(place(task(1, { status: "review", zone: "paint", pr: pr() }))).toMatchObject({ place: "court", step: 2, label: { code: "street.review" } });
    expect(place(task(1, { status: "review", zone: "rim", pr: pr() }))).toMatchObject({ place: "court", step: 3, label: { code: "street.merge" } });
    expect(place(task(1, { status: "blocked" }))).toMatchObject({ place: "kerb", label: { code: "street.input" } });
  });
  it("shows nobody for work that has not started", () => {
    expect(peopleOf(board({ tasks: [task(1, { status: "backlog" }), task(2, { status: "ready" })] }))).toEqual([]);
  });
  it("shows a task and its session as one person, and lets the session speak first", () => {
    const rim = task(1, { status: "review", zone: "rim", pr: pr() });
    expect(only(board({ tasks: [rim], sessions: [session("a", { taskRef: rim.ref, status: "waiting", waitingFor: "input" })] }))).toMatchObject({ id: rim.ref, session: "a", place: "kerb" });
    expect(only(board({ tasks: [rim], sessions: [session("a", { taskRef: rim.ref, status: "busy" })] }))).toMatchObject({ place: "desk", live: true, step: 3 });
    expect(only(board({ tasks: [rim], sessions: [session("a", { taskRef: rim.ref, status: "idle" })] }))).toMatchObject({ place: "court" });
    expect(only(board({ tasks: [task(2)], sessions: [session("a", { taskRef: "acme/shop#2", status: "idle" })] }))).toMatchObject({ place: "rest" });
  });
  it("keeps two sessions of one task apart", () => {
    const people = peopleOf(board({ tasks: [task(1)], sessions: [session("a", { taskRef: "acme/shop#1", status: "waiting" }), session("b", { taskRef: "acme/shop#1" })] }));
    expect(people.map((p) => [p.id, p.session, p.number])).toEqual([["acme/shop#1", "a", 1], ["b", "b", 1]]);
  });
  it("calls the person for an agent that asks", () => {
    const need = { kind: "agent_input", ref: "acme/shop#1", session: null, detail: { code: "x" }, action: "open_task" };
    expect(only(board({ tasks: [task(1)], needs: [need] }))).toMatchObject({ place: "kerb", label: { code: "street.input" } });
  });
  it("gives a pull request without a task a person too", () => {
    expect(only(board({ pulls: [pull(9)] }))).toMatchObject({ id: "acme/shop#9", pull: "acme/shop#9", task: null, place: "court", label: { code: "street.review" } });
    expect(only(board({ pulls: [pull(9, { review: "pass" })] }))).toMatchObject({ place: "court", label: { code: "street.merge" } });
    expect(only(board({ pulls: [pull(9, { isDraft: true })] }))).toMatchObject({ place: "desk", live: false });
    expect(only(board({ pulls: [pull(9, { ci: "fail" })] }))).toMatchObject({ place: "desk", step: 1, label: { code: "street.failing" } });
  });
  it("lets people rest for some hours after their work is done", () => {
    const people = peopleOf(board({ tasks: [task(1, { status: "done", since: hoursAgo(2) }), task(2, { status: "done", since: hoursAgo(30) })] }));
    expect(people).toMatchObject([{ id: "acme/shop#1", place: "rest", merged: true }]);
  });
});

describe("the street", () => {
  it("has a house for each active project, and one for folders outside the config", () => {
    const state = board({ projects: [project("shop"), project("old", { active: false }), project("blog")], sessions: [session("a", { projectId: null, folder: "notes" })] });
    expect(streetOf(state).houses.map((h) => h.id)).toEqual(["shop", "blog", null]);
    expect(streetOf(board()).houses.map((h) => h.id)).toEqual(["shop", "blog"]);
  });
  it("prefers projects where something happens when there are more than six, in the order of the config", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const street = streetOf(board({ projects: ids.map((id) => project(id)), sessions: [session("x", { projectId: "h" })], tasks: [] }));
    expect(street.houses.map((h) => h.id)).toEqual(["a", "b", "c", "d", "e", "h"]);
    expect(street.houses.map((h) => h.look)).toEqual([0, 1, 2, 3, 4, 7]);
  });
  it("draws two desks and two waiting people for each house, and counts the rest", () => {
    const sessions = [...["a", "b", "c"].map((k) => session(k, { status: "waiting", waitingFor: "input" })), ...["d", "e", "f"].map((k) => session(k))];
    const street = streetOf(board({ sessions }));
    expect(street.people.map((p) => p.id)).toEqual(["a", "b", "d", "e"]);
    expect(street.hidden).toBe(2);
  });
  it("shows people who wait to merge before those who wait for a review", () => {
    const tasks = [1, 2, 3, 4].map((n) => task(n, { status: "review", zone: "paint", pr: pr() })).concat(task(5, { status: "review", zone: "rim", pr: pr() }));
    const street = streetOf(board({ tasks }));
    expect(street.people.map((p) => p.number)).toEqual([5, 1, 2, 3]);
    expect(street.hidden).toBe(1);
  });
  it("lays at most three waiting tasks at the door, from GitHub and from other tools", () => {
    const tasks = [1, 2, 3].map((n) => task(n, { status: "ready" }));
    const sources = [{ id: "desk", tasks: [{ id: "T-1", projectId: "blog" }, { id: "T-2", projectId: null }] }];
    const street = streetOf(board({ tasks, bench: tasks.map((t) => t.ref), sources }));
    expect(street.houses[0]?.parcels).toEqual(["acme/shop#1", "acme/shop#2", "acme/shop#3"]);
    expect(street.houses[1]?.parcels).toEqual(["desk T-1"]);
  });
  it("smokes where a heavy job runs", () => {
    const heavy = { capacity: 1, running: [{ where: "BLOG", command: "npm test", since: NOW, reason: "running" }], waiting: [] };
    expect(streetOf(board({ heavy })).houses.map((h) => h.heavy)).toEqual([false, true]);
  });
});

describe("trouble and rest", () => {
  it("marks the house where sessions get in each other's way", () => {
    const clashes = [{ projectId: "blog", kind: "folder", sessions: ["a", "b"], files: [] }];
    expect(streetOf(board({ clashes })).houses.map((h) => h.clash)).toEqual([false, true]);
  });
  it("shows the newest merge first, then idle sessions, then older merges", () => {
    const idle = [1, 2, 3, 4, 5, 6].map((n) => session(`s${n}`, { status: "idle" }));
    const tasks = [task(1, { status: "done", since: hoursAgo(3) }), task(2, { status: "done", since: hoursAgo(1) })];
    expect(streetOf(board({ sessions: idle, tasks })).people.map((p) => p.id)).toEqual(["acme/shop#2", "s1", "s2", "s3", "s4", "s5"]);
  });
});

describe("news", () => {
  const codes = (before: BoardState, after: BoardState) => newsOf(before, after).map((n) => n.code);
  it("tells what changed", () => {
    const rim = task(1, { status: "review", zone: "rim", pr: pr() });
    const quiet = board({ tasks: [rim] });
    expect(newsOf(quiet, board({ tasks: [task(1, { status: "done", since: NOW })] }))).toEqual([{ code: "news.merged", params: { name: "SHOP #1", title: "Task 1" } }]);
    expect(codes(board({ tasks: [task(1)] }), quiet)).toEqual(["news.ready"]);
    expect(codes(board(), board({ sessions: [session("a")] }))).toEqual(["news.started"]);
    expect(codes(board({ sessions: [session("a")] }), board({ sessions: [session("a", { status: "waiting" })] }))).toEqual(["news.waiting"]);
    expect(codes(board({ sessions: [session("a")] }), board({ sessions: [session("a", { status: "lost" })] }))).toEqual(["news.lost"]);
    expect(codes(board({ sessions: [session("a")] }), board({ sessions: [session("a", { status: "idle" })] }))).toEqual(["news.resting"]);
    expect(codes(board({ sessions: [session("a", { status: "waiting" })] }), board({ sessions: [session("a")] }))).toEqual(["news.back"]);
    expect(codes(board(), board({ tasks: [task(3, { status: "ready" })], bench: ["acme/shop#3"] }))).toEqual(["news.arrived"]);
  });
  it("does not call a closed issue without a pull request merged", () => {
    expect(codes(board({ tasks: [task(1)] }), board({ tasks: [task(1, { status: "done", since: NOW })] }))).toEqual(["news.done"]);
  });
  it("says nothing when nothing changed, or when the first data arrives", () => {
    const state = board({ sessions: [session("a")], tasks: [task(1)] });
    expect(newsOf(state, state)).toEqual([]);
    expect(codes(board({ updatedAt: null }), state)).toEqual([]);
  });
  it("keeps a person who gets a task number as the same person", () => {
    const after = board({ tasks: [task(1)], sessions: [session("a", { taskRef: "acme/shop#1" })] });
    expect(codes(board({ sessions: [session("a")], tasks: [task(1, { status: "ready" })] }), after)).toEqual([]);
  });
});
