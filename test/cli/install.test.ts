import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { createWorld } from "../fixtures/world.ts";
import { courtside, start } from "./program.ts";

interface Doctor {
  ok: boolean;
  checks: { level: string; code: string; message: string }[];
}
const LABELS = ["cs:backlog", "cs:ready", "cs:doing", "cs:blocked", "cs:p0", "cs:p1", "cs:p2", "cs:s", "cs:m", "cs:l"];

describe("setup", () => {
  it("creates a config and a program that runs without node on PATH", async () => {
    const world = createWorld({ config: null });
    expect((await courtside(world, "setup")).code).toBe(0);
    const program = join(world.home, "bin", "courtside");
    expect(statSync(program).mode & 0o111).toBeTruthy();
    expect(execFileSync(program, ["version"], { encoding: "utf8", env: { COURTSIDE_HOME: world.home, PATH: "/usr/bin:/bin" } })).toMatch(/^\d+\.\d+\.\d+\n$/);
  });
  it("keeps the user's config when run again and replaces an old program", async () => {
    const world = createWorld();
    const config = readFileSync(join(world.home, "config.yaml"), "utf8");
    mkdirSync(join(world.home, "bin"));
    writeFileSync(join(world.home, "bin", "courtside.mjs"), "old");
    await courtside(world, "setup");
    expect(readFileSync(join(world.home, "config.yaml"), "utf8")).toBe(config);
    expect(readFileSync(join(world.home, "bin", "courtside.mjs"), "utf8")).not.toBe("old");
  });
});

describe("init", () => {
  const project = (world: ReturnType<typeof createWorld>) => world.projectPath("shop-app");
  it("shows the plan and does nothing without a yes", async () => {
    const world = createWorld();
    const result = await courtside(world, "init", "shop-app");
    expect(result.code).toBe(2);
    expect(result.out).toContain("cs:backlog");
    expect(world.read().repos["acme/shop-app"]?.labels).toBeUndefined();
    expect(existsSync(join(project(world), ".courtside"))).toBe(false);
  });
  it("adds labels, the issue template and the rules, once", async () => {
    const world = createWorld();
    expect((await courtside(world, "init", "shop-app", "--yes")).code).toBe(0);
    expect(world.read().repos["acme/shop-app"]?.labels).toEqual(LABELS);
    const template = readFileSync(join(project(world), ".github/ISSUE_TEMPLATE/courtside-task.md"), "utf8");
    expect(template).toMatch(/^---\nname: /);
    for (const section of ["Goal", "Files in scope", "Done when", "Verify with", "Depends on"]) expect(template).toContain(`## ${section}`);
    for (const role of ["coordinator", "worker", "reviewer"]) expect(existsSync(join(project(world), `.courtside/rules/${role}.md`))).toBe(true);
    await courtside(world, "init", "shop-app", "--yes");
    expect(world.read().repos["acme/shop-app"]?.labels).toEqual(LABELS);
  });
  it("never overwrites the project's own rules", async () => {
    const world = createWorld();
    mkdirSync(join(project(world), ".courtside/rules"), { recursive: true });
    writeFileSync(join(project(world), ".courtside/rules/worker.md"), "ours");
    await courtside(world, "init", "shop-app", "--yes");
    expect(readFileSync(join(project(world), ".courtside/rules/worker.md"), "utf8")).toBe("ours");
  });
});

describe("doctor", () => {
  const doctor = async (world: ReturnType<typeof createWorld>) => JSON.parse((await courtside(world, "doctor", "--json")).out) as Doctor;
  it("passes when everything is in place", async () => {
    const world = createWorld();
    await courtside(world, "setup");
    for (const id of ["shop-app", "orders-api", "landing-web", "blog-engine"]) await courtside(world, "init", id, "--yes");
    const report = await doctor(world);
    expect(report.ok).toBe(true);
    expect(report.checks.filter((c) => c.level !== "ok")).toEqual([]);
  });
  it("points at the project that is wrong", async () => {
    const world = createWorld();
    world.write((s) => (s.failing = { "acme/orders-api": "gh: Not Found (HTTP 404)" }));
    const report = await doctor(world);
    expect(report.ok).toBe(false);
    expect(report.checks.find((c) => c.code === "cli.doctor.repo_failed")?.message).toContain("acme/orders-api");
    expect(report.checks.filter((c) => c.code === "cli.doctor.repo")).toHaveLength(3);
  });
  it("reports missing login and read-only access", async () => {
    const world = createWorld();
    world.write((s) => (s.readOnly = true));
    expect((await doctor(world)).checks.map((c) => c.code)).toContain("cli.doctor.repo_readonly");
    world.write((s) => (s.loggedOut = true));
    expect((await doctor(world)).checks.map((c) => c.code)).toContain("cli.doctor.gh_failed");
  });
});

it.each([
  "vi",
  "en",
] as const)("speaks the configured language (%s)", async (language) => {
  const { err } = await courtside(createWorld({ language }), "dance");
  expect(err).toContain(language === "vi" ? "Sai cách dùng" : "usage");
});

describe("config errors", () => {
  it("name the line and field on every command", async () => {
    const world = createWorld({ config: "language: en\nlimits: 3\n" });
    const result = await courtside(world, "tasks");
    expect(result.code).toBe(1);
    expect(result.err).toMatch(/limits/);
    expect(result.err).toMatch(/line 2/i);
  });
  it("tell the user to run setup when there is no config", async () => {
    const result = await start(createWorld({ config: null }), ["tasks"], { env: { LANG: "en_US.UTF-8", LC_ALL: "" } }).done;
    expect(result.code).toBe(1);
    expect(result.err).toContain("setup");
  });
});

it("explains wrong usage with code 2", async () => {
  const world = createWorld();
  for (const args of [["dance"], ["tasks", "--nope"], ["task", "move", "shop-app#1"], ["locks", "extra"], []]) expect((await courtside(world, ...args)).code).toBe(2);
  expect((await courtside(world, "help")).code).toBe(0);
});
