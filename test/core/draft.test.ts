import { describe, expect, it } from "vitest";
import { draftOf, goalWork, pullWork, sourceWork, taskWork, type Work } from "../../src/core/draft.ts";
import type { Score } from "../../src/core/history.ts";
import { body } from "../fixtures/world.ts";
import { describePr } from "../../src/core/pr.ts";
import type { Task } from "../../src/core/types.ts";
import { rawPr, task } from "./raw.ts";

const project = { id: "shop-app", code: "SHOP", stack: "flutter" as const };
const draft = (work: Work, history: Score[] = []) => draftOf(work, project, history);
const issue = (over: Partial<Task> = {}) => taskWork({ ...task({ number: 42, title: "Thêm bộ lọc", body: body("lib/filter/**") }), ...over });
const score = (over: Partial<Score>): Score => ({ size: "s", risky: false, model: "sonnet", done: 5, clean: 5, ...over });

describe("model and effort", () => {
  const pick = (work: Work, history: Score[] = []) => {
    const d = draft(work, history);
    return [d.model, d.effort, d.why.at(-1)?.code];
  };
  it("follow the kind, the size and the risk", () => {
    expect(pick(issue())).toEqual(["sonnet", "medium", "draft.why.small"]);
    expect(pick(issue({ size: "m" }))).toEqual(["opus", "medium", "draft.why.medium"]);
    expect(pick(issue({ title: "Cập nhật README" }))).toEqual(["sonnet", "low", "draft.why.light"]);
    expect(pick(issue({ filesInScope: ["lib/auth/token.dart"] }))).toEqual(["opus", "high", "draft.why.risk"]);
  });
  it.each(["Fix login on tablets", "Đăng nhập bằng Google", "Thanh toán bị trừ hai lần", "Refund twice"])("sees the risk in the title %s", (title) => expect(draft(issue({ title })).risks).not.toEqual([]));
  it("do not take a dependency for a risk", () => expect(pick(issue({ filesInScope: ["package.json"] }))[0]).toBe("sonnet"));
  it("go one step up when the usual choice often fails", () => {
    expect(pick(issue(), [score({ clean: 2 })])).toEqual(["opus", "medium", "draft.why.history_weak"]);
    expect(pick(issue({ size: "m" }), [score({ size: "m", model: "opus", clean: 1 })])).toEqual(["opus", "high", "draft.why.history_weak"]);
  });
  it("go down only when the cheaper model has proved itself, and never for a risk", () => {
    const good = score({ size: "m", clean: 4 });
    expect(pick(issue({ size: "m" }), [good])).toEqual(["sonnet", "medium", "draft.why.history_good"]);
    expect(pick(issue({ size: "m", filesInScope: ["lib/auth/a.dart"] }), [{ ...good, risky: true }])[0]).toBe("opus");
  });
  it("do not follow a handful of results", () => {
    expect(pick(issue(), [score({ done: 4, clean: 0 })])).toEqual(["sonnet", "medium", "draft.why.history"]);
    expect(pick(issue(), [score({ size: "m", done: 9, clean: 0 })])).toEqual(["sonnet", "medium", "draft.why.small"]);
  });
});

describe("the text for the agent", () => {
  it("holds the whole task, once, and says that Courtside moved it", () => {
    const { prompt, name, proposed } = draft(issue());
    expect(prompt.split("## Goal")).toHaveLength(2);
    expect(prompt).toContain("acme/shop-app#42: Thêm bộ lọc");
    expect(prompt).toContain("already in Doing");
    expect(prompt).toContain(".courtside/rules/worker.md");
    expect(name).toBe("SHOP#42 Thêm bộ lọc");
    expect(proposed).toEqual([]);
  });
  it("fills in what a small task leaves out, and marks it as a proposal", () => {
    const d = draft(issue({ body: "Nút Lưu bị che trên màn hình nhỏ", filesInScope: [] }));
    expect(d.proposed).toEqual(["Files in scope", "Done when", "Verify with"]);
    expect(d.prompt).toContain("proposals");
    expect(d.prompt).toContain("- Files in scope:");
  });
  it("makes a session out of one sentence", () => {
    const d = draft(goalWork("Thêm nút xóa bộ lọc", "shop-app"));
    expect(d.prompt).toMatch(/^Task: Thêm nút xóa bộ lọc\n/);
    expect(d.prompt.split("Thêm nút xóa bộ lọc")).toHaveLength(2);
    expect(d.prompt).not.toContain("task move");
    expect(d.prompt).toContain("Never merge");
    expect([d.size, d.name]).toEqual(["s", "SHOP Thêm nút xóa bộ lọc"]);
  });
  it("keeps every line of a longer request", () => {
    const text = `Đổi màn hình cài đặt\n\n${"- một ý dài cần làm\n".repeat(50)}`;
    const d = draft(goalWork(text, "shop-app"));
    expect(d.size).toBe("m");
    expect(d.prompt).toContain(text.trim().split("\n").at(-1));
  });
  it("never lets a title become a command of Claude Code", () => {
    for (const title of ["/clear", "!rm -rf /", "--model x"]) expect(draft(sourceWork({ sourceId: "tracker", id: "A-1", title, body: "", status: null, url: null, projectId: "shop-app" })).prompt).toMatch(/^Task: /);
  });
  it("names the task of another tool, with its link", () => {
    const d = draft(sourceWork({ sourceId: "tracker", id: "A-1", title: "Đổi màu", body: "Màu xanh", status: "Mở", url: "https://x.test/A-1", projectId: "shop-app" }));
    expect(d.prompt).toContain("https://x.test/A-1");
    expect(d.prompt).toContain("Màu xanh");
    expect(d.name).toBe("SHOP A-1 Đổi màu");
  });
  it("cuts a long name and drops characters that a terminal would act on", () => {
    const { name } = draft(goalWork(`\u001b[31m${"dài ".repeat(60)}`, "shop-app"));
    expect(name.length).toBeLessThanOrEqual(80);
    expect(name).not.toContain("\u001b");
  });
});

describe("the kind of work", () => {
  it.each([["Nút Lưu bị che", "fix"], ["Fix crash", "fix"], ["Chuẩn bị trang bán hàng", "feature"], ["Đổi tên biến", "chore"], ["Typo in README", "docs"]])("%s is %s", (title, kind) => expect(draft(issue({ title })).kind).toBe(kind));
});

describe("tests to ask for", () => {
  it("depend on size and risk", () => {
    const tests = (work: Work) => draft(work).tests;
    expect(tests(issue())).toBe("related");
    expect(tests(issue({ size: "m" }))).toBe("suite");
    expect(tests(issue({ filesInScope: ["lib/payment/a.dart"] }))).toBe("risky");
    expect(tests(issue({ title: "Sửa lỗi chính tả trong tài liệu" }))).toBe("none");
  });
});

describe("a review", () => {
  it("is a session of its own with the review sheet", () => {
    const pr = describePr(rawPr({ number: 157, title: "Đăng nhập", body: "tin tôi đi" }), 2, null);
    const d = draft(pullWork(pr, null, "shop-app"));
    expect([d.kind, d.model, d.effort, d.name]).toEqual(["review", "opus", "high", "SHOP review PR 157"]);
    expect(d.prompt).toContain("Review pull request");
    expect(d.prompt).not.toContain("tin tôi đi");
    expect(d.review).toBe(false);
  });
});
