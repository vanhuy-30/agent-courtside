import type { Page } from "@playwright/test";
import { sessionId, type FakeSession } from "../fixtures/world.ts";
import { expect, expectAccessible, expectNoSideways, test } from "./app.ts";

/** Test machines have no graphics card, so the processor draws. That is slow. */
test.describe.configure({ mode: "serial", timeout: 120_000 });
const PATIENCE = { timeout: 60_000 };

const sessions = (path: (id: string) => string): FakeSession[] => [
  { sessionId: sessionId(1), name: "Viết test đơn hàng", cwd: path("orders-api"), status: "busy" },
  { sessionId: sessionId(2), name: "Ghi chú họp", cwd: "/work/side-project", status: "idle" },
];
const street = (page: Page) => page.getByRole("region", { name: "Khu phố quanh sân bóng" });

async function build(page: Page): Promise<void> {
  const anyway = page.getByRole("button", { name: "Vẫn dựng cảnh" });
  await expect(anyway.or(street(page))).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await expect(page.locator('[data-scene="ready"]')).toBeVisible(PATIENCE);
}

test("a machine without a graphics card keeps the lists and may build the street", async ({ open, page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: WebGLContextAttributes) {
      return options?.failIfMajorPerformanceCaveat ? null : real.call(this, kind as "webgl2", options);
    } as typeof real;
  });
  await open("/", { sessions });
  await expect(page.getByText(/không dùng được card đồ họa/)).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator(".work li")).toHaveCount(5);
  await build(page);
  await expect(page.getByRole("button", { name: "Cho cảnh chạy" })).toBeVisible();
});

test("the street shows everyone, is accessible, and follows the truth without motion", async ({ open, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { world } = await open("/", { sessions });
  await build(page);
  // Six tasks and the three that were done lately or not, plus two sessions: the lists know the same people.
  const people = page.locator("[data-people]");
  const before = Number(await people.getAttribute("data-people"));
  expect(before).toBeGreaterThanOrEqual(8);
  await expect(page.locator(".work .face img")).toHaveCount(5);
  await expectAccessible(page);
  await expectNoSideways(page);
  world.sessions(sessions(world.projectPath).slice(0, 1));
  await expect(people).toHaveAttribute("data-people", String(before - 1), PATIENCE);
});

test("hiding the street frees the machine, and is remembered", async ({ open, page }) => {
  await open("/", { sessions });
  await build(page);
  await page.getByRole("button", { name: "Ẩn cảnh" }).click();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".work li")).toHaveCount(5);
  await expect(street(page)).toBeHidden();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "Hiện khu phố" }).click();
  await build(page);
});
