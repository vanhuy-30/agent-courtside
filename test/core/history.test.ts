import { describe, expect, it } from "vitest";
import { followLaunches, scoresOf, type Launch } from "../../src/core/history.ts";
import type { PrInfo, Task } from "../../src/core/types.ts";
import { task } from "./raw.ts";

const launch = (over: Partial<Launch> = {}): Launch => ({ at: "2026-12-01T00:00:00Z", projectId: "shop-app", key: "acme/shop-app#42", session: "7c5dcf5d", kind: "feature", size: "s", risky: false, model: "sonnet", effort: "medium", fouls: null, done: false, ...over });
const now = (over: Partial<Task>): Task[] => [{ ...task({ number: 42 }), ...over }];
const pr = (fouls: number) => ({ fouls }) as PrInfo;

describe("results of earlier sessions", () => {
  it("remembers the highest number of fouls while the pull request is open", () => {
    const [a] = followLaunches([launch()], now({ status: "review", pr: pr(2) }));
    const [b] = followLaunches([a as Launch], now({ status: "review", pr: pr(1) }));
    expect(b).toMatchObject({ fouls: 2, done: false });
    expect(followLaunches([b as Launch], now({ status: "done", pr: null }))[0]).toMatchObject({ fouls: 2, done: true });
  });
  it("returns the same list when nothing is new, so nothing is written", () => {
    const list = [launch({ fouls: 0 })];
    expect(followLaunches(list, now({ status: "review", pr: pr(0) }))).toBe(list);
  });
  it("counts only work that is done and whose pull request was seen", () => {
    const list = [launch({ done: true, fouls: 0 }), launch({ done: true, fouls: 1 }), launch({ done: true }), launch({ fouls: 0 }), launch({ kind: "review", done: true, fouls: 0 }), launch({ model: "default", done: true, fouls: 0 })];
    expect(scoresOf(list)).toEqual([{ size: "s", risky: false, model: "sonnet", done: 2, clean: 1 }]);
  });
  it("credits a task that was given twice to the last session only", () => {
    const list = [launch({ model: "sonnet", at: "2026-12-01T00:00:00Z" }), launch({ model: "opus", at: "2026-12-02T00:00:00Z" })];
    expect(followLaunches(list, now({ status: "review", pr: pr(1) })).map((l) => l.fouls)).toEqual([null, 1]);
  });
});
