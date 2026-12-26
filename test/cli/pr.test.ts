import { describe, expect, it } from "vitest";
import type { PullInfo } from "../../src/core/types.ts";
import { ago, body, createWorld, issue, sha, type FakePr, type FakeState } from "../fixtures/world.ts";
import { courtside, json } from "./program.ts";

const pull = (number: number, more: Partial<FakePr> = {}): FakePr => ({ number, title: `PR ${number}`, createdAt: ago(90), commits: [{ oid: sha(number), at: ago(80), contexts: [{ name: "test", conclusion: "SUCCESS", at: ago(70) }] }], ...more });
const state = (): FakeState => ({
  repos: {
    "acme/shop-app": {
      issues: {
        42: issue(42, "Sửa tổng tiền", "doing", 100, { body: body("`src/cart/**`"), prs: [pull(142, { body: "Đã chạy `npm test`: 24 passed", files: [{ path: "src/cart/total.ts" }, { path: "src/auth/token.ts", additions: 500 }] })] }),
        43: issue(43, "Chưa có PR", "ready", 100),
      },
      pulls: [pull(150, { title: "Đổi màu nút", files: [{ path: "src/button.css" }] })],
    },
  },
});

describe("courtside pr", () => {
  it.each(["shop-app#42", "acme/shop-app#142"])("prepares the review, asked by task or by pull request (%s)", async (ref) => {
    const { code, out } = await courtside(createWorld({ state: state() }), "pr", ref);
    expect(code).toBe(0);
    expect(out).toContain("PR #142");
    expect(out).toContain("https://github.com/acme/shop-app/pull/142");
    expect(out).toMatch(/Đăng nhập và quyền: src\/auth\/token\.ts/);
    expect(out).toMatch(/Ngoài phạm vi task: src\/auth\/token\.ts/);
    expect(out).toMatch(/npm test: PR có nhắc/);
    expect(out).toMatch(/Nên mở một phiên review riêng/);
  });
  it("works for a pull request without a task", async () => {
    const { out } = await courtside(createWorld({ state: state() }), "pr", "shop-app#150");
    expect(out).toContain("Đổi màu nút");
    expect(out).toMatch(/Tự xem là đủ/);
    const found = await json<PullInfo & { task: string | null }>(createWorld({ state: state() }), "pr", "shop-app#150");
    expect(found).toMatchObject({ task: null, pr: { number: 150, pack: { files: 1, separateReview: false } } });
  });
  it("says when there is nothing to review", async () => {
    const world = createWorld({ state: state() });
    expect(await courtside(world, "pr", "shop-app#43")).toMatchObject({ code: 3, err: expect.stringContaining("không có PR") as string });
    expect((await courtside(world, "pr", "shop-app#999")).code).toBe(3);
  });
  it("leaves the long parts out of the list that agents read", async () => {
    const { tasks } = await json<{ tasks: { pr: object | null }[] }>(createWorld({ state: state() }), "tasks");
    expect(tasks.find((t) => t.pr)?.pr).not.toHaveProperty("pack");
  });
});
