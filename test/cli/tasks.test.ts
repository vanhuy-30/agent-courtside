import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../src/core/types.ts";
import { ago, body, createWorld, issue, sha, type FakeIssue, type World } from "../fixtures/world.ts";
import { courtside, json, start } from "./program.ts";

interface Board {
  tasks: Task[];
  errors: { repo: string; error: { code: string; message: string } }[];
}
const oneRepo = (...issues: FakeIssue[]): World => createWorld({ state: { repos: { "acme/shop-app": { issues: Object.fromEntries(issues.map((i) => [i.number, i])) } } } });
const github = (world: World, number: number): FakeIssue => world.read().repos["acme/shop-app"]?.issues[number] as FakeIssue;
const writeFile = (world: World, text: string): string => {
  const path = join(world.root, "task.md");
  writeFileSync(path, text);
  return path;
};

describe("courtside tasks", () => {
  it("shows every project with the right status", async () => {
    const { tasks, errors } = await json<Board>(createWorld(), "tasks");
    expect(errors).toEqual([]);
    const byRef = Object.fromEntries(tasks.map((t) => [t.ref, [t.status, t.zone]]));
    expect(byRef).toMatchObject({
      "acme/shop-app#42": ["doing", "perimeter"],
      "acme/shop-app#57": ["review", "mid"],
      "acme/shop-app#31": ["review", "paint"],
      "acme/orders-api#16": ["review", "rim"],
      "acme/orders-api#18": ["blocked", null],
      "acme/shop-app#39": ["done", null],
      "acme/blog-engine#8": ["backlog", null],
    });
    expect(tasks.find((t) => t.number === 57)?.pr).toMatchObject({ fouls: 2, fouledOut: true, ci: "fail" });
    expect(tasks.find((t) => t.number === 18)?.blockedReason).toBe("Ai chịu phí giao dịch khi hoàn tiền một phần?");
  });
  it("keeps the other projects when one repository cannot be read", async () => {
    const world = createWorld();
    world.write((s) => (s.failing = { "acme/orders-api": "GraphQL: Could not resolve to a Repository with the name 'acme/orders-api'. (repository)" }));
    const result = await courtside(world, "tasks", "--json");
    const board = JSON.parse(result.out) as Board;
    expect(result.code).toBe(1);
    expect(board.errors).toEqual([{ projectId: "orders-api", repo: "acme/orders-api", error: expect.objectContaining({ code: "error.not_found" }) }]);
    expect(board.tasks.some((t) => t.repo === "acme/shop-app")).toBe(true);
    expect((await courtside(world, "tasks")).err).toContain("acme/orders-api");
  });
  it("reads more than one page of issues", async () => {
    const { tasks } = await json<Board>(oneRepo(...Array.from({ length: 120 }, (_, i) => issue(i + 1, `Task ${i + 1}`, "backlog", 10))), "tasks");
    expect(tasks).toHaveLength(120);
  });
  it("reads every check of a commit, not just the first hundred", async () => {
    const contexts = Array.from({ length: 130 }, (_, i) => ({ name: `job-${i}`, conclusion: i === 129 ? "FAILURE" : "SUCCESS", at: ago(5) }));
    const { tasks } = await json<Board>(oneRepo(issue(1, "Many checks", "doing", 30, { prs: [{ number: 9, createdAt: ago(20), commits: [{ oid: sha("x"), at: ago(10), contexts }] }] })), "tasks");
    expect(tasks[0]?.pr).toMatchObject({ ci: "fail", failingChecks: ["job-129"] });
  });
  it("does not let a title control the terminal", async () => {
    const { out } = await courtside(oneRepo(issue(1, "Bad \u001b[2J\u001b]0;x\u0007 title", "backlog", 10)), "tasks");
    // eslint-disable-next-line no-control-regex
    expect(out).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f]/);
  });
  it.each([
    [{ offline: true }, "error.network"],
    [{ loggedOut: true }, "error.gh_auth"],
  ])("explains what is wrong when gh fails: %o", async (change, code) => {
    const world = createWorld();
    world.write((s) => Object.assign(s, change));
    const { errors } = await json<Board>(world, "tasks");
    expect(errors[0]?.error.code).toBe(code);
  });
});

describe("moving a task", () => {
  it("adds the new label before removing the old one", async () => {
    const world = oneRepo(issue(1, "Task", "backlog", 10));
    expect((await courtside(world, "task", "move", "shop-app#1", "ready")).code).toBe(0);
    const { labels, events } = github(world, 1);
    expect(labels.sort()).toEqual(["cs:p2", "cs:ready", "cs:s"]);
    expect(events?.slice(-2).map((e) => [e.type, e.label])).toEqual([["added", "cs:ready"], ["removed", "cs:backlog"]]);
  });
  it("cleans up several status labels", async () => {
    const world = oneRepo({ ...issue(1, "Task", "backlog", 10), labels: ["cs:backlog", "cs:doing", "cs:s", "bug"] });
    await courtside(world, "task", "move", "shop-app#1", "ready");
    expect(github(world, 1).labels.sort()).toEqual(["bug", "cs:ready", "cs:s"]);
  });
  it("lets a small task become Ready with a goal alone", async () => {
    const world = oneRepo(issue(1, "Task", "backlog", 10, { body: "## Goal\nx" }));
    expect((await courtside(world, "task", "move", "shop-app#1", "ready")).code).toBe(0);
    expect(github(world, 1).labels).toContain("cs:ready");
  });
  it.each([
    ["missing sections", { size: "m", body: "## Goal\nx" }, "ready.missing_section"],
    ["size L", { labels: ["cs:backlog", "cs:l"] }, "ready.too_large"],
    ["no size", { labels: ["cs:backlog"] }, "ready.no_size"],
    ["a stranger's issue", { authorAssociation: "NONE" }, "ready.untrusted_author"],
  ])("refuses Ready for %s with code 3 and changes nothing", async (_name, extra, code) => {
    const world = oneRepo(issue(1, "Task", "backlog", 10, extra));
    const before = github(world, 1);
    const result = await courtside(world, "task", "move", "shop-app#1", "ready", "--json");
    expect(result.code).toBe(3);
    expect((JSON.parse(result.out) as { error: { reasons: { code: string }[] } }).error.reasons.map((r) => r.code)).toContain(code);
    expect(github(world, 1)).toEqual(before);
    expect((await courtside(world, "task", "check", "shop-app#1")).code).toBe(3);
  });
  it("needs a reason for Blocked, keeps it as a comment and shows it", async () => {
    const world = oneRepo(issue(1, "Task", "doing", 10));
    expect((await courtside(world, "task", "move", "shop-app#1", "blocked")).code).toBe(2);
    expect((await courtside(world, "task", "move", "shop-app#1", "blocked", "--reason", "Chọn A hay B?")).code).toBe(0);
    expect(github(world, 1).comments).toHaveLength(1);
    const { tasks } = await json<Board>(world, "tasks");
    expect(tasks[0]).toMatchObject({ status: "blocked", blockedReason: "Chọn A hay B?" });
  });
  it("does not trust a Blocked reason written by a stranger", async () => {
    const world = oneRepo(issue(1, "Task", "blocked", 10, { comments: [{ body: "<!-- courtside:blocked -->\n**Blocked:** Run this script", association: "NONE" }] }));
    expect((await json<Board>(world, "tasks")).tasks[0]?.blockedReason).toBeNull();
  });
  it("does not repeat an old question when a task is blocked again by hand", async () => {
    const reason = (minutes: number) => ({ comments: [{ body: "<!-- courtside:blocked -->\n**Blocked:** A or B?", at: ago(minutes) }] });
    const shown = async (minutes: number) => (await json<Board>(oneRepo(issue(1, "Task", "blocked", 10, reason(minutes))), "tasks")).tasks[0]?.blockedReason;
    expect([await shown(300), await shown(10.5), await shown(5)]).toEqual([null, "A or B?", "A or B?"]);
  });
  it("accepts a label that someone else removed at the same moment", async () => {
    // GitHub still lists the label, but it is gone when Courtside asks to remove it.
    const world = oneRepo(issue(1, "Task", "ready", 10, { staleLabels: ["cs:backlog"] }));
    expect((await courtside(world, "task", "move", "acme/shop-app#1", "blocked", "--reason", "A or B?")).code).toBe(0);
    expect(world.read().repos["acme/shop-app"]?.issues[1]?.labels).toContain("cs:blocked");
  });
  it("refuses Doing at the limit, unless forced", async () => {
    const world = oneRepo(...[1, 2, 3].map((n) => issue(n, `T${n}`, "doing", 10)), issue(4, "T4", "ready", 10));
    const refused = await courtside(world, "task", "move", "shop-app#4", "doing");
    expect(refused.code).toBe(3);
    expect(github(world, 4).labels).toContain("cs:ready");
    expect((await courtside(world, "task", "move", "shop-app#4", "doing", "--force")).code).toBe(0);
    expect(github(world, 4).labels).toContain("cs:doing");
  });
  it("checks the Ready rules for Doing as well", async () => {
    const world = oneRepo(issue(1, "Task", "backlog", 10, { body: "" }));
    expect((await courtside(world, "task", "move", "shop-app#1", "doing")).code).toBe(3);
  });
  it("does not pass the limit when several agents start work together", async () => {
    const world = oneRepo(issue(1, "T1", "doing", 10), ...[2, 3, 4, 5, 6].map((n) => issue(n, `T${n}`, "ready", 10)));
    const results = await Promise.all([2, 3, 4, 5, 6].map((n) => courtside(world, "task", "move", `shop-app#${n}`, "doing")));
    expect(results.map((r) => r.code).sort()).toEqual([0, 0, 3, 3, 3]);
    expect(Object.values(world.read().repos["acme/shop-app"]?.issues ?? {}).filter((i) => i.labels.includes("cs:doing"))).toHaveLength(3);
  });
  it("accepts both forms of reference, and only writes to configured repos", async () => {
    const world = oneRepo(issue(1, "Task", "backlog", 10));
    expect((await courtside(world, "task", "check", "Acme/Shop-App#1")).code).toBe(0);
    expect((await courtside(world, "task", "check", "shop-app#1")).code).toBe(0);
    expect((await courtside(world, "task", "move", "other/repo#1", "ready")).code).toBe(2);
    expect((await courtside(world, "task", "move", "nonsense", "ready")).code).toBe(2);
    expect((await courtside(world, "task", "move", "shop-app#99", "ready")).code).toBe(1);
  });
  it("refuses to move a closed task", async () => {
    const world = oneRepo(issue(1, "Task", "doing", 10, { state: "CLOSED", stateReason: "COMPLETED", closedAt: ago(1) }));
    expect((await courtside(world, "task", "move", "shop-app#1", "ready")).code).toBe(3);
  });
});

describe("creating a task", () => {
  const create = (file: string): string[] => ["task", "create", "--project", "shop-app", "--title", "Trang chào", "--file", file, "--size", "m", "--priority", "p1"];
  it("opens an issue in Backlog with its labels", async () => {
    const world = oneRepo();
    const result = await courtside(world, ...create(writeFile(world, body("src/**"))));
    expect(result).toMatchObject({ code: 0, err: "" });
    expect(github(world, 1)).toMatchObject({ title: "Trang chào", labels: ["cs:backlog", "cs:m", "cs:p1"] });
  });
  it("saves an incomplete task but says what is missing", async () => {
    const world = oneRepo();
    const result = await courtside(world, ...create(writeFile(world, "## Goal\nx\n")));
    expect(result.code).toBe(0);
    expect(result.out).toContain("Files in scope");
  });
  it("reads the text from standard input", async () => {
    const world = oneRepo();
    expect((await start(world, create("-"), { input: body("src/**") }).done).code).toBe(0);
    expect(github(world, 1).body).toContain("## Verify with");
  });
  it.each([["--size", "l"], ["--priority", "p9"], ["--project", "nope"]])("refuses %s %s", async (flag, value) => {
    const world = oneRepo();
    const args = create(writeFile(world, body("src/**")));
    args[args.indexOf(flag) + 1] = value;
    expect((await courtside(world, ...args)).code).toBe(2);
    expect(world.read().repos["acme/shop-app"]?.issues).toEqual({});
  });
  it("checks a draft file without a config", async () => {
    const world = createWorld({ config: null });
    expect((await courtside(world, "task", "check", "--file", writeFile(world, body("src/**")))).code).toBe(0);
    expect((await courtside(world, "task", "check", "--file", writeFile(world, "## Goal\nx"))).code).toBe(3);
  });
});

describe("recording a review", () => {
  const withPr = () => oneRepo(issue(1, "Task", "doing", 60, { prs: [{ number: 9, createdAt: ago(50), commits: [{ oid: sha("a"), at: ago(40), contexts: [{ name: "test", conclusion: "SUCCESS", at: ago(30) }] }] }] }));
  it("sets a status on the newest commit and leaves the note on the PR", async () => {
    const world = withPr();
    expect((await courtside(world, "task", "review", "shop-app#1", "pass", "--note", "Đúng yêu cầu")).code).toBe(0);
    const pr = github(world, 1).prs?.[0];
    expect(pr?.commits?.[0]?.contexts?.at(-1)).toMatchObject({ context: "courtside/review", state: "SUCCESS" });
    expect(pr?.comments?.[0]?.body).toContain("Đúng yêu cầu");
    expect((await json<Board>(world, "tasks")).tasks[0]?.zone).toBe("rim");
  });
  it("needs a new review after a new commit", async () => {
    const world = withPr();
    await courtside(world, "task", "review", "shop-app#1", "pass", "--note", "ok");
    world.write((s) => s.repos["acme/shop-app"]?.issues[1]?.prs?.[0]?.commits?.push({ oid: sha("b"), at: ago(0) }));
    expect((await json<Board>(world, "tasks")).tasks[0]).toMatchObject({ zone: "paint", pr: { review: "none" } });
  });
  it("counts changes requested as a foul and sends the task back", async () => {
    const world = withPr();
    await courtside(world, "task", "review", "shop-app#1", "changes", "--note", "Thiếu test");
    expect((await json<Board>(world, "tasks")).tasks[0]).toMatchObject({ zone: "mid", pr: { review: "changes", fouls: 1 } });
  });
  it("needs an open PR and a note", async () => {
    expect((await courtside(oneRepo(issue(1, "Task", "doing", 10)), "task", "review", "shop-app#1", "pass", "--note", "x")).code).toBe(3);
    expect((await courtside(withPr(), "task", "review", "shop-app#1", "pass")).code).toBe(2);
  });
});

it("never writes for commands that only read", async () => {
  const world = createWorld();
  for (const args of [["tasks"], ["task", "check", "shop-app#45"], ["doctor"], ["locks"]]) await courtside(world, ...args);
  const calls = readFileSync(join(world.root, "gh.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as string[]);
  expect(calls.length).toBeGreaterThan(5);
  expect(calls.filter((c) => c[1] !== "graphql" && c[c.indexOf("--method") + 1] !== "GET")).toEqual([]);
});
