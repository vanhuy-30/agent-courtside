import { describe, expect, it } from "vitest";
import { clashesOf, follow, parseSessions, sessionInfos, type Place, type RawSession, type Track } from "../../src/core/sessions.ts";
import { commit, rawPr, task } from "./raw.ts";

const ID = "11111111-2222-4333-8444-555555555555";
const id = (n: number): string => `${ID.slice(0, -1)}${n}`;
const raw = (overrides: Partial<RawSession> = {}): RawSession => ({ key: ID, sessionId: ID, attachId: null, name: "Sửa giỏ hàng", cwd: "/code/shop-app", status: "idle", waitingFor: null, startedAt: "2026-12-01T00:00:00.000Z", ...overrides });
const place = (overrides: Partial<Place> = {}): Place => ({ projectId: "shop-app", folder: "/code/shop-app", branch: "main", changed: null, ...overrides });
const T = 1_800_000_000_000;

describe("reading the list of sessions", () => {
  const one = (fields: object) => parseSessions([{ cwd: "/code/a", kind: "interactive", startedAt: T, sessionId: ID, name: "A", pid: 1, ...fields }])[0];
  it("keeps the state, the name and where it runs", () => {
    expect(one({ status: "waiting", waitingFor: "permission prompt" })).toEqual({ key: ID, sessionId: ID, attachId: null, name: "A", cwd: "/code/a", status: "waiting", waitingFor: "permission", startedAt: new Date(T).toISOString() });
    expect(one({ status: "busy" })?.status).toBe("busy");
    expect(one({ status: "idle" })?.status).toBe("idle");
  });
  it.each([["input needed", "input"], ["sandbox request", "sandbox"], ["worker request", "worker"], ["dialog open", "dialog"], ["something new", "other"], [undefined, "other"]])("a session that waits for %s", (waitingFor, expected) => {
    expect(one({ status: "waiting", waitingFor })?.waitingFor).toBe(expected);
  });
  it("reads the state of background sessions, which may have no process", () => {
    const background = (state: string, more: object = {}) => one({ kind: "background", id: "7c5dcf5d", state, ...more });
    expect(background("blocked")).toMatchObject({ status: "waiting", attachId: "7c5dcf5d" });
    expect(background("blocked", { status: "idle" })?.status).toBe("waiting");
    expect(background("working")?.status).toBe("busy");
    expect(background("failed")?.status).toBe("failed");
    expect(background("done")?.status).toBe("idle");
    expect(background("stopped")).toBeUndefined();
  });
  it("takes nothing for granted", () => {
    expect(parseSessions({ sessions: [] })).toEqual([]);
    expect(parseSessions([null, 3, {}, { cwd: 5 }])).toEqual([]);
    // An id ends up in a command, so only a plain one is used.
    expect(one({ sessionId: "x; rm -rf /", id: "$(whoami)" })).toMatchObject({ sessionId: null, attachId: null });
    expect(one({ name: undefined, startedAt: "soon" })).toMatchObject({ name: null, startedAt: null });
  });
});

describe("following sessions over time", () => {
  const start: Track = { at: 0, seen: {}, lost: {} };
  it("remembers since when a session has been in its state", () => {
    const first = follow(start, [raw({ status: "busy" })], T);
    // It may have been busy for hours before anyone looked.
    expect(first.seen[ID]?.since).toBeNull();
    const second = follow(first, [raw({ status: "waiting" })], T + 5000);
    expect(second.seen[ID]?.since).toBe(T + 5000);
    expect(follow(second, [raw({ status: "waiting" })], T + 9000).seen[ID]?.since).toBe(T + 5000);
  });
  it("reports a session that vanished in the middle of its work, but not at once", () => {
    const busy = follow(start, [raw({ status: "busy" })], T);
    const gone = follow(busy, [], T + 5000);
    expect(gone.lost).toEqual({});
    const later = follow(gone, [], T + 40_000);
    expect(later.lost[ID]?.session.name).toBe("Sửa giỏ hàng");
    // It is back, for example because it was resumed.
    expect(follow(later, [raw({ status: "idle" })], T + 60_000).lost).toEqual({});
    expect(follow({ ...later, at: T + 25 * 3_600_000 }, [], T + 25 * 3_600_000).lost).toEqual({});
  });
  it("draws no conclusion from a time when nobody looked, such as a night with the lid closed", () => {
    const evening = follow(start, [raw({ status: "busy" })], T);
    expect(follow(evening, [], T + 8 * 3_600_000)).toMatchObject({ seen: {}, lost: {} });
    expect(follow(evening, [raw({ status: "waiting" })], T + 8 * 3_600_000).seen[ID]?.since).toBeNull();
  });
  it("needs to miss a session twice, however far apart the looks are", () => {
    const busy = follow(start, [raw({ status: "busy" })], T);
    const once = follow(busy, [], T + 60_000);
    expect(once.lost).toEqual({});
    expect(follow(once, [], T + 90_000).lost[ID]).toBeDefined();
  });
  it("says nothing about a quiet session that was closed", () => {
    expect(follow(follow(start, [raw()], T), [], T + 60_000).lost).toEqual({});
  });
  it("cannot offer to reopen a session without an id", () => {
    expect(follow(follow(start, [raw({ sessionId: null, status: "busy" })], T), [], T + 60_000).lost).toEqual({});
  });
});

describe("what is shown about a session", () => {
  const show = (sessions: RawSession[], options: Partial<Parameters<typeof sessionInfos>[0]> = {}) => sessionInfos({ track: follow({ at: 0, seen: {}, lost: {} }, sessions, T), places: Object.fromEntries(sessions.map((s) => [s.cwd, place()])), tasks: [], stops: {}, claude: "claude", now: T, ...options });
  it("puts the ones that need the person first", () => {
    const list = show([raw({ key: "a", status: "idle" }), raw({ key: "b", status: "busy" }), raw({ key: "c", status: "waiting", waitingFor: "input" })]);
    expect(list.map((s) => s.key)).toEqual(["c", "b", "a"]);
  });
  it("names the folder when the project is not in the config", () => {
    expect(show([raw({ cwd: "/work/secret-tool" })], { places: {} })[0]).toMatchObject({ projectId: null, folder: "secret-tool", branch: null });
  });
  it("does not show a session that is gone as if it were still there", () => {
    const track = follow(follow({ at: 0, seen: {}, lost: {} }, [raw({ status: "busy" })], T), [], T + 5000);
    expect(show([], { track })).toEqual([]);
  });
  it("offers a command only where it is safe", () => {
    // A second copy of a live session would write to the same history.
    expect(show([raw({ status: "waiting" })])[0]?.command).toBeNull();
    expect(show([raw({ attachId: "7c5dcf5d", status: "waiting" })])[0]?.command).toBe("claude attach 7c5dcf5d");
    const track: Track = { at: T, seen: {}, lost: { [ID]: { session: raw({ cwd: "/code/it's here" }), at: T } } };
    expect(show([], { track, claude: "/Applications/My Claude/claude" })[0]).toMatchObject({ status: "lost", command: `cd '/code/it'\\''s here' && '/Applications/My Claude/claude' --resume ${ID}` });
  });
  it("shows why a session stopped until it works again", () => {
    const stops = { [ID]: { error: "rate_limit", at: T - 1000 } };
    expect(show([raw()], { stops })[0]).toMatchObject({ status: "stopped", problem: "rate_limit" });
    expect(show([raw({ status: "busy" })], { stops })[0]).toMatchObject({ status: "busy", problem: null });
    expect(show([raw()], { stops: { [ID]: { error: "rate_limit", at: T - 25 * 3_600_000 } } })[0]?.status).toBe("idle");
  });
  it("finds the task by the branch of its pull request, or by a number in the name", () => {
    const withPr = task({ number: 7, prs: [rawPr({ headRef: "fix-cart", commits: [commit("a1")] })] });
    const plain = task({ number: 8 });
    const tasks = [withPr, plain];
    const ref = (session: Partial<RawSession>, at: Partial<Place> = {}) => sessionInfos({ track: follow({ at: 0, seen: {}, lost: {} }, [raw(session)], T), places: { "/code/shop-app": place(at) }, tasks, stops: {}, claude: "claude", now: T })[0]?.taskRef;
    expect(ref({}, { branch: "fix-cart" })).toBe("acme/shop-app#7");
    expect(ref({ name: "Làm #8 nhé" })).toBe("acme/shop-app#8");
    expect(ref({ name: "Làm #8 và #7" })).toBeNull();
    expect(ref({ name: "Làm #99" })).toBeNull();
    expect(ref({ name: "Làm #8" }, { projectId: "orders-api" })).toBeNull();
  });
});

describe("sessions in each other's way", () => {
  const infos = (list: [number, Partial<RawSession>][]) => list.map(([n, s]) => raw({ key: id(n), sessionId: id(n), ...s }));
  it("warns about two active sessions in one folder", () => {
    const places = { "/code/shop-app": place(), "/code/shop-app/lib": place() };
    const both = infos([[1, { status: "busy" }], [2, { status: "waiting", cwd: "/code/shop-app/lib" }]]);
    expect(clashesOf(both, places)).toEqual([{ projectId: "shop-app", kind: "folder", sessions: [id(1), id(2)], files: [] }]);
    expect(clashesOf(infos([[1, { status: "busy" }], [2, { status: "idle" }]]), places)).toEqual([]);
  });
  it("warns about files changed in two working trees of a project", () => {
    const places = { "/a": place({ folder: "/a", changed: ["lib/cart.dart", "lib/a.dart"] }), "/b": place({ folder: "/b", changed: ["lib/cart.dart"] }), "/c": place({ projectId: "orders-api", folder: "/c", changed: ["lib/cart.dart"] }) };
    const list = infos([[1, { cwd: "/a" }], [2, { cwd: "/b" }], [3, { cwd: "/c" }]]);
    expect(clashesOf(list, places)).toEqual([{ projectId: "shop-app", kind: "files", sessions: [id(1), id(2)], files: ["lib/cart.dart"] }]);
  });
  it("says nothing about folders outside the config", () => {
    expect(clashesOf(infos([[1, { status: "busy", cwd: "/x" }], [2, { status: "busy", cwd: "/x" }]]), {})).toEqual([]);
  });
});
