import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { SAMPLE_CONFIG } from "../../src/core/config.ts";
import { mockupState } from "../fixtures/world.ts";
import { expect, expectAccessible, test } from "./app.ts";

test("without a config it shows how to set up, then opens by itself", async ({ open, page }) => {
  const { world } = await open("/", { config: null });
  await expect(page.getByRole("heading", { name: /No config yet|Chưa có cấu hình/ })).toBeVisible();
  await expect(page.getByText(/courtside\.mjs" setup$/)).toBeVisible();
  await expect(page.getByText(join(world.home, "config.yaml"))).toBeVisible();
  await expectAccessible(page);
  writeFileSync(join(world.home, "config.yaml"), "language: vi\nlimits: 3\n");
  await expect(page.getByRole("heading", { name: "File cấu hình có lỗi" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/limits.*2|2.*limits/)).toBeVisible();
});

test("right after setup it asks for the first project", async ({ open, page }) => {
  const { world } = await open("/", { config: "language: vi\nprojects: []\n" });
  writeFileSync(join(world.home, "config.yaml"), SAMPLE_CONFIG);
  await expect(page.getByRole("heading", { name: /^(No projects yet|Chưa có dự án nào)$/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(join(world.home, "config.yaml"))).toBeVisible();
  await expectAccessible(page);
});

test("never says that nothing is waiting when nothing could be read", async ({ open, page }) => {
  await open("/?task=acme/shop-app/45", { state: { ...mockupState(), offline: true } });
  await expect(page.getByRole("dialog").getByRole("heading")).toHaveText("Chưa có dữ liệu.");
  await page.getByRole("button", { name: "Đóng" }).click();
  await expect(page.getByRole("main")).toHaveText("Chưa có dữ liệu.");
  await expectAccessible(page);
});

test("two failures keep both reasons", async ({ open, page }) => {
  await open("/board");
  for (const ref of [/blog-engine#8/, /landing-web#30/]) {
    await page.getByRole("button", { name: ref }).click();
    await page.getByRole("menuitem", { name: "Chuyển sang Ready" }).click();
  }
  await expect(page.getByRole("alert")).toHaveText([/blog-engine#8.*quá lớn/, /landing-web#30.*cỡ/]);
  await page.getByRole("alert").first().getByRole("button", { name: "Đã hiểu" }).click();
  await expect(page.getByRole("alert")).toHaveText([/landing-web#30/]);
});

test("without tasks it points to /courtside:plan", async ({ open, page }) => {
  await open("/", { state: { repos: { "acme/shop-app": { issues: {} } } } });
  await expect(page.getByText("/courtside:plan shop-app <mục tiêu>")).toBeVisible();
  await page.getByRole("link", { name: "Bảng task" }).click();
  await expect(page.getByText("/courtside:plan shop-app <mục tiêu>")).toBeVisible();
  await expectAccessible(page);
});

test("when gh is not logged in it names the command", async ({ open, page }) => {
  await open("/", { state: { loggedOut: true, repos: { "acme/shop-app": { issues: {} } } } });
  await expect(page.getByText("gh auth login", { exact: true })).toBeVisible();
  await expectAccessible(page);
});

test("one broken repo does not hide the others", async ({ open, page }) => {
  const { world } = await open("/projects");
  await expect(page.getByRole("table")).toBeVisible();
  world.write((s) => (s.failing = { "acme/orders-api": "gh: Not Found (HTTP 404)" }));
  await page.getByRole("button", { name: "Cập nhật" }).click();
  await expect(page.getByRole("status").filter({ hasText: "acme/orders-api" })).toContainText("Đang hiện dữ liệu lúc");
  await page.goto(new URL("/", page.url()).href);
  await expect(page.getByRole("link", { name: /Sửa tổng tiền giỏ hàng/ })).toBeVisible();
  await expectAccessible(page);
});

test("offline keeps the old data, says from when, and locks every change", async ({ open, page }) => {
  const { world } = await open("/board");
  await expect(page.getByRole("link", { name: "Màn hình lịch sử đơn" })).toBeVisible();
  world.write((s) => (s.offline = true));
  await page.getByRole("button", { name: "Cập nhật" }).click();
  await expect(page.getByRole("status")).toContainText(/Đang hiện dữ liệu lúc \d\d:\d\d/);
  const card = page.locator(".card", { hasText: "Màn hình lịch sử đơn" });
  await expect(card.getByRole("button")).toBeDisabled();
  await expect(card).toHaveAttribute("draggable", "false");
  await card.getByRole("link").click();
  for (const name of ["P1", "Backlog", "Blocked"]) await expect(page.getByRole("dialog").getByRole("button", { name, exact: true })).toBeDisabled();
  world.write((s) => (s.offline = false));
  await page.getByRole("button", { name: "Đóng" }).click();
  await page.getByRole("button", { name: "Cập nhật" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(card.getByRole("button")).toBeEnabled();
});

test("a stopped server locks changes too", async ({ open, page }) => {
  const app = await open("/board");
  await expect(page.locator(".card").first()).toBeVisible();
  await app.stop();
  await expect(page.getByRole("status")).toContainText("Không kết nối được với Courtside", { timeout: 10_000 });
  await expect(page.locator(".card").first().getByRole("button")).toBeDisabled();
  await expect(page.getByText(/cập nhật .* trước/)).toHaveCount(0);
});

test("a failed change goes back and gives the reason", async ({ open, page }) => {
  const app = await open("/board");
  const before = app.github(8, "acme/blog-engine");
  const backlog = page.getByRole("region", { name: /Backlog/ });
  await backlog.getByRole("button", { name: /acme\/blog-engine#8/ }).click();
  await page.getByRole("menuitem", { name: "Chuyển sang Ready" }).click();
  await expect(page.getByRole("alert")).toContainText("Cỡ L quá lớn, cần chia nhỏ");
  await expect(backlog.getByRole("link", { name: "Tìm kiếm bài viết" })).toBeVisible();
  expect(app.github(8, "acme/blog-engine")).toEqual(before);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Đã hiểu" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
