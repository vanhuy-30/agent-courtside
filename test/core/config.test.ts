import { describe, expect, it } from "vitest";
import { parseConfig, SAMPLE_CONFIG } from "../../src/core/config.ts";

const good = `language: vi
limits:
  active_projects: 2
  running_tasks: 3
  review_queue: 3
  heavy_jobs: 1
  min_free_memory_percent: 20
  fouls_before_stop: 2
  stale_hours: 24
projects:
  - id: shop-app
    name: Shop App
    code: SHOP
    repo: acme/shop-app
    path: ~/Develops/shop-app
    stack: flutter
    priority: 1
    active: true
`;
const machine = { memoryGb: 32, cores: 10 };
const problems = (text: string) => {
  const result = parseConfig(text, machine);
  return result.ok ? [] : result.problems.map((p) => [p.code, p.field, p.line]);
};

describe("config", () => {
  it("reads a correct file, with AO off by default", () => {
    expect(parseConfig(good, machine)).toMatchObject({ ok: true, config: { language: "vi", projects: [{ id: "shop-app", priority: 1 }], ao: { enabled: false } } });
    expect(parseConfig(`${good}ao:\n  enabled: true\n`, machine)).toMatchObject({ ok: true, config: { ao: { enabled: true } } });
  });
  it("follows sessions unless told not to, and lets the person name the program", () => {
    const sessions = (text: string) => {
      const result = parseConfig(good + text, machine);
      return result.ok ? result.config.sessions : result.problems.map((p) => [p.code, p.field]);
    };
    expect(sessions("")).toEqual({ enabled: true, command: null });
    expect(sessions("sessions:\n  enabled: false\n")).toEqual({ enabled: false, command: null });
    expect(sessions("sessions:\n  command: ~/bin/claude\n")).toEqual({ enabled: true, command: "~/bin/claude" });
    expect(sessions("sessions:\n  command: rm -rf\n  color: red\n")).toEqual([["config.invalid", "sessions.command"], ["config.unknown_field", "sessions.color"]]);
  });
  it("reads connectors for other tools", () => {
    const sources = (text: string) => {
      const result = parseConfig(good + text, machine);
      return result.ok ? result.config.sources : result.problems.map((p) => [p.code, p.field]);
    };
    const known = /- id: ([\w-]+)/.exec(good)?.[1] ?? "";
    expect(sources("")).toEqual([]);
    expect(sources("sources:\n  - { id: tracker, name: Tracker, command: ~/bin/tracker }\n")).toEqual([{ id: "tracker", name: "Tracker", command: "~/bin/tracker", project: null }]);
    expect(sources(`sources:\n  - { id: tracker, name: Tracker, command: /bin/t, project: ${known} }\n`)).toMatchObject([{ project: known }]);
    expect(sources("sources:\n  - { id: T, name: Tracker, command: curl x, project: nope }\n")).toEqual([["config.invalid", "sources[0].id"], ["config.invalid", "sources[0].command"], ["config.invalid", "sources[0].project"]]);
    expect(sources("sources:\n  - { id: a, name: A, command: /a }\n  - { id: a, name: B, command: /b }\n")).toEqual([["config.duplicate", "sources[1].id"]]);
  });
  it("accepts the sample that setup writes", () => expect(parseConfig(SAMPLE_CONFIG, machine).ok).toBe(true));
  it.each([
    ["running_tasks: 3", "running_tasks: 9", ["config.invalid", "limits.running_tasks", 4]],
    ["running_tasks: 3", "running_tasks: three", ["config.invalid", "limits.running_tasks", 4]],
    ["language: vi", "language: fr", ["config.invalid", "language", 1]],
    ["code: SHOP", "code: Shop", ["config.invalid", "projects[0].code", 13]],
    ["id: shop-app", "id: Shop_App", ["config.invalid", "projects[0].id", 11]],
    ["repo: acme/shop-app", "repo: shop-app", ["config.invalid", "projects[0].repo", 14]],
    ["repo: acme/shop-app", "repo: acme/..", ["config.invalid", "projects[0].repo", 14]],
    ["stack: flutter", "stack: cobol", ["config.invalid", "projects[0].stack", 16]],
    ["active: true", "active: yes please", ["config.invalid", "projects[0].active", 18]],
    ["    active: true\n", "", ["config.missing", "projects[0].active", 11]],
    ["  stale_hours: 24", "  stale_hour: 24", ["config.unknown_field", "limits.stale_hour", 9]],
  ])("reports the line and field when %s becomes %s", (from, to, expected) => expect(problems(good.replace(from, to))).toContainEqual(expected));
  it("reports a repeated project", () => {
    const twice = `${good}${good.slice(good.indexOf("  - id"))}`;
    expect(problems(twice)).toEqual([["config.duplicate", "projects[1].id", 19], ["config.duplicate", "projects[1].code", 21], ["config.duplicate", "projects[1].repo", 22]]);
  });
  it("reports broken YAML and files of another shape", () => {
    expect(problems("language: [vi")[0]?.[0]).toBe("config.syntax");
    expect(problems("- a")).toEqual([["config.not_a_map", "-", 1]]);
    expect(problems("")).toEqual([["config.not_a_map", "-", 1]]);
  });
});
