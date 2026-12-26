import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Clash, SessionInfo } from "../../src/core/sessions.ts";
import { createWorld, sessionId, type World } from "../fixtures/world.ts";
import { courtside, json, start } from "./program.ts";

interface Listed {
  sessions: SessionInfo[];
  clashes: Clash[];
  problem: { code: string; message: string } | null;
}
const listed = (world: World) => json<Listed>(world, "sessions");
const git = (folder: string, ...args: string[]): void => void execFileSync("git", ["-C", folder, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "init.defaultBranch=main", ...args], { stdio: "ignore" });

/** A repository with one commit, and a remote so that there is a main branch to compare with. */
function repository(folder: string): void {
  git(folder, "init", "-b", "main");
  mkdirSync(join(folder, "lib"), { recursive: true });
  for (const f of ["cart", "profile", "home"]) writeFileSync(join(folder, "lib", `${f}.dart`), "1\n");
  git(folder, "add", ".");
  git(folder, "commit", "-m", "first");
  git(folder, "update-ref", "refs/remotes/origin/main", "HEAD");
  git(folder, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
}
/** A PATH with everything but `claude`. */
function withoutClaude(world: World): NodeJS.ProcessEnv {
  const bin = join(world.root, "bin");
  mkdirSync(bin);
  copyFileSync("test/fixtures/bin/gh", join(bin, "gh"));
  chmodSync(join(bin, "gh"), 0o755);
  return { PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter), HOME: join(world.root, "user") };
}

describe("courtside sessions", () => {
  it("lists every session with its project, also those without a task or a project", async () => {
    const world = createWorld({
      sessions: (path) => [
        { sessionId: sessionId(1), name: "Sửa giỏ hàng", cwd: join(path("shop-app"), "."), status: "waiting", waitingFor: "permission prompt" },
        { sessionId: sessionId(2), name: "Ghi chú", cwd: "/work/other-tool", status: "busy" },
      ],
    });
    const { sessions, problem } = await listed(world);
    expect(problem).toBeNull();
    expect(sessions).toMatchObject([
      { name: "Sửa giỏ hàng", projectId: "shop-app", status: "waiting", waitingFor: "permission" },
      { name: "Ghi chú", projectId: null, folder: "other-tool", status: "busy" },
    ]);
    const { out, code } = await courtside(world, "sessions");
    expect(code).toBe(0);
    expect(out).toMatch(/Đang chờ bạn \(1\)\n {2}SHOP · Sửa giỏ hàng · cần cấp quyền/);
    expect(out).toMatch(/Đang làm \(1\)\n {2}other-tool · Ghi chú/);
  });

  it("finds the project of a worktree, and the task by its branch", async () => {
    const world = createWorld();
    const main = world.projectPath("shop-app");
    repository(main);
    const tree = join(world.root, "elsewhere");
    git(main, "worktree", "add", "-b", "task-157", tree);
    world.sessions([{ sessionId: sessionId(1), name: "Google", cwd: join(tree, "lib"), status: "idle" }]);
    // PR 157 of issue 57 comes from the branch task-157.
    expect((await listed(world)).sessions).toMatchObject([{ projectId: "shop-app", branch: "task-157", folder: "elsewhere", taskRef: "acme/shop-app#57" }]);
  });

  it("warns when two working trees change the same file, whether committed or not", async () => {
    const world = createWorld();
    const main = world.projectPath("shop-app");
    repository(main);
    const tree = join(world.root, "tree");
    git(main, "worktree", "add", "-b", "work", tree);
    for (const file of ["cart", "profile"]) writeFileSync(join(tree, "lib", `${file}.dart`), "2\n");
    git(tree, "commit", "-am", "second");
    writeFileSync(join(main, "lib", "cart.dart"), "3\n");
    writeFileSync(join(main, "lib", "home.dart"), "3\n");
    world.sessions([{ sessionId: sessionId(1), cwd: main, status: "idle" }, { sessionId: sessionId(2), cwd: tree, status: "busy" }]);
    expect((await listed(world)).clashes).toEqual([{ projectId: "shop-app", kind: "files", sessions: expect.arrayContaining([sessionId(1), sessionId(2)]), files: ["lib/cart.dart"] }]);
    expect((await courtside(world, "sessions")).out).toMatch(/! SHOP: .*lib\/cart\.dart/);
  });

  it("warns about two active sessions in one folder", async () => {
    const world = createWorld({ sessions: (path) => [1, 2].map((n) => ({ sessionId: sessionId(n), cwd: path("shop-app"), status: "busy" })) });
    expect((await listed(world)).clashes).toMatchObject([{ kind: "folder" }]);
  });

  it("can be turned off, and then asks nobody", async () => {
    const world = createWorld({ sessionConfig: { enabled: false } });
    world.sessions("not json");
    expect(await listed(world)).toEqual({ sessions: [], clashes: [], problem: null });
  });

  it("says so when Claude Code is missing or answers nonsense", async () => {
    const world = createWorld();
    const { code, err } = await start(world, ["sessions"], { env: withoutClaude(world) }).done;
    expect([code, err]).toEqual([1, expect.stringContaining("Không tìm thấy Claude Code")]);
    world.sessions("<html>");
    expect((await listed(world)).problem?.code).toBe("error.claude_failed");
  });

  it("falls back to the newest copy inside the Claude app on macOS", async () => {
    const world = createWorld({ sessions: () => [{ sessionId: sessionId(1), name: "Trong app", cwd: "/work/a", status: "idle" }] });
    const env = withoutClaude(world);
    for (const version of ["2.1.9", "2.1.10"]) {
      const folder = join(env["HOME"] as string, "Library/Application Support/Claude/claude-code", version, "hash/claude.app/Contents/MacOS");
      mkdirSync(folder, { recursive: true });
      if (version === "2.1.10") copyFileSync("test/fixtures/bin/claude", join(folder, "claude"));
      else writeFileSync(join(folder, "claude"), "#!/bin/sh\nexit 9\n");
      chmodSync(join(folder, "claude"), 0o755);
    }
    const { out } = await start(world, ["sessions", "--json"], { env }).done;
    expect((JSON.parse(out) as Listed).sessions).toHaveLength(process.platform === "darwin" ? 1 : 0);
  });

  it("uses the program from the config first", async () => {
    const world = createWorld({ sessions: () => [{ id: "7c5dcf5d", kind: "background", cwd: "/work/a", state: "blocked" }], sessionConfig: { command: join(process.cwd(), "test/fixtures/bin/claude") } });
    const { out } = await start(world, ["sessions", "--json"], { env: withoutClaude(world) }).done;
    expect((JSON.parse(out) as Listed).sessions[0]?.command).toBe(`${join(process.cwd(), "test/fixtures/bin/claude")} attach 7c5dcf5d`);
  });
});

describe("a session that stops because of an error", () => {
  const stop = (world: World, input: object) => start(world, ["hook", "stop-failure"], { input: JSON.stringify(input) }).done;
  it("is noted by the hook, without anything it said", async () => {
    const world = createWorld({ sessions: (path) => [{ sessionId: sessionId(1), name: "Sửa giỏ hàng", cwd: path("shop-app"), status: "idle" }] });
    const done = await stop(world, { session_id: sessionId(1), error: "rate_limit", error_details: "429", last_assistant_message: "bí mật", cwd: "/work" });
    expect([done.code, done.out, done.err]).toEqual([0, "", ""]);
    const folder = join(world.home, "stops");
    expect(readdirSync(folder)).toEqual([`${sessionId(1)}.json`]);
    expect(Object.keys(JSON.parse(readFileSync(join(folder, `${sessionId(1)}.json`), "utf8")) as object)).toEqual(["error", "at"]);
    expect((await listed(world)).sessions).toMatchObject([{ status: "stopped", problem: "rate_limit" }]);
    expect((await courtside(world, "standup")).out).toMatch(/Cần bạn:\n {2}.*Sửa giỏ hàng.*Hết lượt dùng AI/);
  });
  it("never disturbs Claude Code, whatever it is given", async () => {
    const world = createWorld({ config: null });
    expect((await stop(world, { session_id: "../../evil", error: "rate_limit" })).code).toBe(0);
    expect((await start(world, ["hook", "stop-failure"], { input: "nonsense" }).done).code).toBe(0);
    expect(existsSync(join(world.home, "stops"))).toBe(false);
  });
  it("is wired up in the plugin, and stays silent until Courtside is set up", () => {
    const hooks = JSON.parse(readFileSync("plugin/hooks/hooks.json", "utf8")) as { hooks: Record<string, { hooks: { command: string }[] }[]> };
    const command = hooks.hooks["StopFailure"]?.[0]?.hooks[0]?.command ?? "";
    expect(command).toContain("hook stop-failure");
    expect(execFileSync("/bin/sh", ["-c", command], { env: { PATH: "/usr/bin:/bin", HOME: "/nonexistent" }, encoding: "utf8" })).toBe("");
  });
});
