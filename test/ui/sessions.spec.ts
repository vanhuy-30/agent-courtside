import type { Page } from "@playwright/test";
import { ago, body, issue, mockupState, sessionId, sha, type FakeSession, type FakeState } from "../fixtures/world.ts";
import { expect, expectAccessible, expectNoSideways, test } from "./app.ts";

const sessions = (path: (id: string) => string): FakeSession[] => [
  { sessionId: sessionId(1), name: "Sửa giỏ hàng #42", cwd: path("shop-app"), status: "waiting", waitingFor: "permission prompt", startedAt: Date.parse(ago(130)) },
  { sessionId: sessionId(2), name: "Viết test đơn hàng", cwd: path("orders-api"), status: "busy", startedAt: Date.parse(ago(20)) },
  { sessionId: sessionId(3), name: "Dọn thư viện", cwd: path("orders-api"), status: "busy", startedAt: Date.parse(ago(5)) },
  { sessionId: sessionId(4), name: "Ghi chú họp", cwd: "/work/side-project", status: "idle", startedAt: Date.parse(ago(600)) },
  { id: "7c5dcf5d", kind: "background", name: "Chạy nền", cwd: path("landing-web"), state: "failed", startedAt: Date.parse(ago(60)) },
];
const panel = (page: Page) => page.getByRole("region", { name: /Phiên Claude Code/ });
const needs = (page: Page) => page.getByRole("complementary", { name: /Cần bạn/ });

test("every session is on the first page, and the waiting one leads the list", async ({ open, page }) => {
  await open("/", { sessions });
  await expect(needs(page).getByRole("listitem").first()).toContainText("Sửa giỏ hàng #42: cần cấp quyền");
  await expect(panel(page).getByRole("listitem")).toHaveCount(5);
  await expect(panel(page).getByRole("listitem").filter({ hasText: "Ghi chú họp" })).toContainText("side-project");
  await expect(panel(page)).toContainText("2 phiên đang chạy trong cùng một thư mục");
  await expectAccessible(page);
  await expectNoSideways(page);
  // The session names task 42, so the task knows about it too.
  await panel(page).getByRole("link", { name: /shop-app#42/ }).click();
  await expect(page.getByRole("dialog").getByText("Sửa giỏ hàng #42 · Đang chờ bạn")).toBeVisible();
});

test("sessions show up without a single task, and without GitHub", async ({ open, page }) => {
  await open("/", { sessions, state: { repos: { "acme/shop-app": { issues: {} } } } });
  await expect(needs(page)).toContainText("Sửa giỏ hàng");
  await expect(panel(page).getByRole("listitem")).toHaveCount(5);
  await expect(page.getByText("/courtside:plan shop-app <mục tiêu>")).toBeVisible();
  await expectAccessible(page);
  await open("/", { sessions, state: { ...mockupState(), offline: true } });
  await expect(panel(page).getByRole("listitem")).toHaveCount(5, { timeout: 10_000 });
});

test("a background session can be reopened by a command", async ({ open, page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open("/", { sessions });
  const line = needs(page).getByRole("listitem").filter({ hasText: "Chạy nền" });
  await line.getByRole("button", { name: /Chép lệnh mở lại/ }).click();
  await expect(line.getByText("Đã chép")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("claude attach 7c5dcf5d");
});

test("says so when sessions cannot be followed", async ({ open, page }) => {
  const { world } = await open("/", { sessions });
  world.sessions("<html>");
  await expect(panel(page)).toContainText("Không đọc được danh sách phiên", { timeout: 15_000 });
  await expect(panel(page).getByRole("listitem")).toHaveCount(0);
});

/** Records what would pop up on the desktop. */
async function fakeNotifications(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shown: string[] = [];
    class Fake {
      static permission = "default";
      static requestPermission = () => Promise.resolve((Fake.permission = "granted"));
      constructor(title: string, options: { body: string }) {
        shown.push(`${title} | ${options.body}`);
      }
      close(): void {}
    }
    Object.assign(window, { Notification: Fake, shown, away: false });
    document.hasFocus = () => !(window as unknown as { away: boolean }).away;
    Object.defineProperty(document, "visibilityState", { get: () => ((window as unknown as { away: boolean }).away ? "hidden" : "visible") });
  });
}
const shown = (page: Page) => page.evaluate(() => (window as unknown as { shown: string[] }).shown);

test("tells once when a session starts to wait while the person looks elsewhere", async ({ open, page }) => {
  await fakeNotifications(page);
  const { world } = await open("/", { sessions });
  await panel(page).getByRole("button", { name: "Bật thông báo" }).click();
  await expect(panel(page).getByRole("button", { name: "Tắt thông báo" })).toBeVisible();
  await page.evaluate(() => {
    Object.assign(window, { away: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  world.sessions(sessions(world.projectPath).map((s) => (s.sessionId === sessionId(2) ? { ...s, status: "waiting", waitingFor: "input needed" } : s)));
  await expect.poll(() => shown(page), { timeout: 25_000 }).toEqual(["Orders API | Viết test đơn hàng: chờ bạn trả lời"]);
});

test("stays quiet unless it is turned on", async ({ open, page }) => {
  await fakeNotifications(page);
  const { world } = await open("/", { sessions: () => [] });
  await expect(panel(page)).toContainText("Không có phiên Claude Code nào đang mở");
  world.sessions([{ sessionId: sessionId(1), name: "A", cwd: "/work/a", status: "waiting" }]);
  await expect(needs(page)).toContainText("A: đang chờ bạn", { timeout: 15_000 });
  expect(await shown(page)).toEqual([]);
});

const pulls = (): FakeState => {
  const commits = [{ oid: sha("p"), at: ago(80), contexts: [{ name: "test", conclusion: "SUCCESS", at: ago(70) }] }];
  const files = [{ path: "src/cart/total.ts" }, { path: "src/auth/token.ts", additions: 420 }, { path: "src/very/long/path/that/never/ends/because/somebody/likes/folders/component.ts" }];
  return {
    repos: {
      "acme/shop-app": {
        issues: { 42: issue(42, "Sửa tổng tiền", "doing", 100, { body: body("`src/cart/**`"), prs: [{ number: 142, title: "Sửa tổng tiền", createdAt: ago(90), body: "Đã chạy `npm test`: 24 passed", files, commits }] }) },
        pulls: [{ number: 150, title: "Đổi màu nút", createdAt: ago(50), author: "ann", body: "<img src=x onerror=alert(1)> Nút **xanh**", files: [{ path: "src/button.css" }], commits }],
      },
    },
  };
};

test("a task with a pull request shows what to review first", async ({ open, page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open("/?task=acme/shop-app/42", { state: pulls() });
  const pack = page.getByRole("dialog").getByRole("region", { name: "Gói review" });
  await expect(pack).toContainText("Nên mở một phiên review riêng");
  await expect(pack).toContainText(/Đăng nhập và quyền\s*src\/auth\/token\.ts/);
  await expect(pack).toContainText(/npm test\s*PR có nhắc/);
  await expect(pack).toContainText("Chạy đúng như mô tả");
  await expectAccessible(page);
  await expectNoSideways(page);
  await pack.getByRole("button", { name: "Chép phiếu review" }).click();
  await expect(pack.getByText("Đã chép")).toBeVisible();
  const sheet = await page.evaluate(() => navigator.clipboard.readText());
  expect(sheet).toContain("https://github.com/acme/shop-app/pull/142");
  expect(sheet).not.toContain("24 passed");
});

test("a pull request without a task has a place of its own", async ({ open, page }) => {
  await open("/", { state: pulls() });
  const list = page.getByRole("region", { name: /Pull request chưa gắn task/ });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await list.getByRole("link", { name: "Đổi màu nút" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Đổi màu nút" })).toBeVisible();
  await expect(dialog).toContainText("Tự xem là đủ");
  await dialog.getByText("Người làm viết").click();
  await expect(dialog.getByText("<img src=x onerror=alert(1)>")).toBeVisible();
  await expect(dialog.locator("img")).toHaveCount(0);
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/);
});
