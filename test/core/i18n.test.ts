import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KINDS } from "../../src/core/history.ts";
import { duration, translate } from "../../src/core/i18n.ts";
import { STOP_ERRORS } from "../../src/core/sessions.ts";
import en from "../../src/ui/locales/en.json" with { type: "json" };
import vi from "../../src/ui/locales/vi.json" with { type: "json" };

const dictionaries: Record<string, Record<string, string>> = { vi, en };
const sources = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(join("src", f), "utf8")).join("\n");

describe("translations", () => {
  it("have the same keys and placeholders in both languages", () => {
    const shape = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.endsWith("_one")).map(([k, v]) => [k, [...v.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort()]).sort());
    expect(shape(en)).toEqual(shape(vi));
    // A text for "one" only exists beside the general one. Vietnamese rarely needs it.
    for (const d of [en, vi]) expect(Object.keys(d).filter((k) => k.endsWith("_one") && !(k.slice(0, -4) in d))).toEqual([]);
  });
  it("cover every key the code names", () => {
    const groups = [...new Set(Object.keys(vi).map((k) => k.split(".")[0]))].join("|");
    const used = [...sources.matchAll(new RegExp(`["'\`]((?:${groups})\\.[a-z_]+(?:\\.[a-z_]+)*)["'\`]`, "g"))].map((m) => m[1] as string).filter((k) => k !== "config.yaml");
    expect(used.length).toBeGreaterThan(50);
    expect([...new Set(used)].filter((k) => !(k in vi))).toEqual([]);
  });
  it("cover keys that are put together at run time", () => {
    const families: Record<string, string[]> = {
      status: ["backlog", "ready", "doing", "review", "blocked", "done"],
      ci: ["pass", "fail", "pending", "none"],
      review: ["pass", "changes", "none"],
      "need.session": ["permission", "input", "sandbox", "worker", "dialog", "other", ...STOP_ERRORS, "failed", "lost"],
      "session.status": ["waiting", "busy", "idle", "stopped", "failed", "lost"],
      "session.why": ["permission", "input", "sandbox", "worker", "dialog", "other", ...STOP_ERRORS],
      "pack.risk": ["secrets", "auth", "money", "data", "permissions", "build", "dependencies"],
      "draft.kind": [...KINDS],
      "draft.tests": ["none", "related", "suite", "risky", "review"],
      "draft.why": ["review", "risk", "medium", "small", "light", "history", "history_weak", "history_good"],
      "draft.proposal": ["files_in_scope", "done_when", "verify_with"],
      "clash": ["folder", "files"],
      "need.kind": ["session_waiting", "session_stopped", "session_lost"],
      "ui.need": ["session_waiting", "session_stopped", "session_lost"],
      street: ["permission", "input", "waiting", "stopped", "lost", "fouls", "failing", "review", "merge"],
      "street.power": ["none", "software"],
      "street.turn": ["home", "left", "right", "up", "down", "closer", "farther"],
      news: ["merged", "done", "ready", "started", "waiting", "lost", "back", "resting", "arrived"],
      "ui.zone": ["perimeter", "mid", "paint", "rim"],
      agent: ["working", "needs_input", "no_signal"],
      memory: ["normal", "warning", "critical", "low", "unknown"],
      config: ["syntax", "not_a_map", "missing", "unknown_field", "invalid", "duplicate"],
      "next.depends": ["open", "unknown", "not_on_default_branch"],
    };
    const keys = Object.entries(families).flatMap(([family, names]) => names.map((n) => (family === "next.depends" ? `${family}_${n}` : `${family}.${n}`)));
    expect(keys.filter((k) => !(k in vi))).toEqual([]);
  });
  it("fill placeholders and show unknown keys", () => {
    expect(translate({ a: "{x} of {y}" }, "a", { x: 1 })).toBe("1 of {y}");
    expect(translate({}, "nope")).toBe("nope");
    const tasks = { tasks: "{count} tasks", tasks_one: "1 task" };
    expect([0, 1, 2].map((count) => translate(tasks, "tasks", { count }))).toEqual(["0 tasks", "1 task", "2 tasks"]);
  });
});

describe("durations", () => {
  const show = (minutes: number, language = "vi") => duration(dictionaries[language] ?? {}, minutes * 60_000);
  it("reads naturally", () => {
    expect([show(0), show(3), show(70), show(600), show(3000)]).toEqual(["chưa tới 1 phút", "3 phút", "1 giờ 10 phút", "10 giờ", "2 ngày"]);
    expect([show(1, "en"), show(61, "en"), show(1500, "en")]).toEqual(["1 minute", "1 hour 1 minute", "1 day"]);
  });
});
