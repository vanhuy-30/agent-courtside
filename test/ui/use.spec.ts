import { ago, mockupState, sha } from "../fixtures/world.ts";
import { expect, expectAccessible, test } from "./app.ts";

test("the court tells the same story as the mockup", async ({ open, page }) => {
  await open();
  const zone = (name: string) => page.getByRole("region", { name });
  await expect(zone("Đang code").getByRole("listitem")).toHaveText([/42.*1 giờ 10 phút/, /19.*25 phút/]);
  await expect(zone("Đang kiểm tra").getByRole("listitem")).toHaveText([/57.*CI fail, 2 lỗi/]);
  await expect(zone("Chờ review").getByRole("listitem")).toHaveText([/31/]);
  await expect(zone("Chờ merge").getByRole("listitem")).toHaveText([/16/]);
  const needs = page.getByRole("complementary", { name: "Cần bạn (4)" });
  await expect(needs.getByRole("listitem")).toHaveText([/API #18.*Hội ý.*Ai chịu phí.*Trả lời/, /API #16.*Chờ merge.*Mở PR/, /SHOP #57.*2 lỗi.*Xem lỗi/, /SHOP #31.*Chờ review.*Mở PR/]);
  for (const line of await needs.getByRole("listitem").all()) await expect(line.locator("a, button")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Dự bị · Ready" }).getByRole("listitem")).toHaveText([/SHOP #45/, /API #20/, /WEB #27/, /SHOP #46/]);
});

test("everything works with the keyboard alone", async ({ open, page }) => {
  const app = await open("/board");
  await expect(page.locator(".card").first()).toBeVisible();
  const reach = async (name: RegExp): Promise<void> => {
    for (let i = 0; i < 60; i += 1) {
      await page.keyboard.press("Tab");
      const text = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
      if (name.test(text)) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };
  // Move Ready to Backlog with the menu.
  await reach(/trạng thái của acme\/shop-app#45/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Chuyển sang Backlog" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Chuyển sang Blocked" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => app.github(45).labels).toContain("cs:backlog");
  await expect(page.getByRole("link", { name: "Màn hình lịch sử đơn" })).toBeFocused();
  // Open a task, close it, and end up where we were.
  await reach(/^Hoàn tiền một phần$/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(page.url()).toContain("task=acme/orders-api/18".replaceAll("/", "%2F"));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("link", { name: "Hoàn tiền một phần" })).toBeFocused();
  // Change the page.
  await page.getByRole("link", { name: "Courtside" }).or(page.getByRole("link", { name: "Sân đấu" })).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".court")).toBeVisible();
});

test("dragging moves a card, and Blocked asks for a reason first", async ({ open, page }) => {
  const app = await open("/board");
  const column = (name: string) => page.getByRole("region", { name: new RegExp(`^${name}`) });
  const card = page.locator(".card", { hasText: "Màn hình lịch sử đơn" });
  await card.dragTo(column("Backlog"));
  await expect(column("Backlog").getByRole("link", { name: "Màn hình lịch sử đơn" })).toBeVisible();
  await expect.poll(() => app.github(45).labels).toContain("cs:backlog");
  await expect(card).not.toHaveClass(/pending/);

  await card.dragTo(column("Blocked"));
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Chuyển sang Blocked" })).toBeDisabled();
  await expectAccessible(page);
  await dialog.getByLabel("Cần gì để làm tiếp?").fill("Dùng lịch nào?");
  await dialog.getByRole("button", { name: "Chuyển sang Blocked" }).click();
  await expect(column("Blocked").getByText("Dùng lịch nào?")).toBeVisible();
  expect(app.github(45).labels).toContain("cs:blocked");

  // Doing, Review and Done follow from what really happens.
  await page.locator(".card", { hasText: "Trang bảng giá mới" }).dragTo(column("Doing"));
  await expect(column("Ready").getByRole("link", { name: "Trang bảng giá mới" })).toBeVisible();
  expect(app.github(27, "acme/landing-web").labels).toContain("cs:ready");
});

test("answering a blocked task writes a comment and makes it Ready", async ({ open, page }) => {
  const app = await open();
  await page.getByRole("link", { name: /Trả lời/ }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel("Câu trả lời của bạn").fill("Khách chịu phí.");
  await panel.getByRole("button", { name: "Trả lời và chuyển sang Ready" }).click();
  await expect(panel.getByText("Ready ·")).toBeVisible();
  await expect.poll(() => app.github(18, "acme/orders-api").labels).toContain("cs:ready");
  expect(app.github(18, "acme/orders-api").comments?.at(-1)?.body).toBe("Khách chịu phí.");
  await expect(panel.getByLabel("Câu trả lời của bạn")).toHaveCount(0);
});

test("typed text is still there when sending fails", async ({ open, page }) => {
  const app = await open("/?task=acme/orders-api/18");
  const answer = page.getByRole("dialog").getByLabel("Câu trả lời của bạn");
  await answer.fill("Khách chịu phí.");
  app.world.write((s) => (s.readOnly = true));
  await page.getByRole("button", { name: "Trả lời và chuyển sang Ready" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await expect(answer).toHaveValue("Khách chịu phí.");

  await page.goto(`${app.url}/board`);
  await page.locator(".card", { hasText: "Màn hình lịch sử đơn" }).getByRole("button").click();
  await page.getByRole("menuitem", { name: "Chuyển sang Blocked" }).click();
  await page.getByLabel("Cần gì để làm tiếp?").fill("Dùng lịch nào?");
  await page.getByRole("dialog").getByRole("button", { name: "Chuyển sang Blocked" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Cần gì để làm tiếp?")).toHaveValue("Dùng lịch nào?");
});

test("the panel changes priority and copies the assignment", async ({ open, page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const app = await open("/?task=acme/shop-app/45");
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "P2" }).click();
  await expect.poll(() => app.github(45).labels).toContain("cs:p2");
  await expect(panel.getByRole("button", { name: "P2" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("button", { name: "P2" })).toBeFocused();
  await panel.getByRole("button", { name: "Chép phiếu giao việc" }).click();
  await expect(panel.getByText("Đã chép")).toBeVisible();
  const sheet = await page.evaluate(() => navigator.clipboard.readText());
  for (const part of ["acme/shop-app#45: Màn hình lịch sử đơn", "https://github.com/acme/shop-app/issues/45", "Follow `.courtside/rules/worker.md`", "task move acme/shop-app#45 doing", "## Verify with"]) expect(sheet).toContain(part);
});

test("an open pull request leaves only Blocked to choose", async ({ open, page }) => {
  const state = mockupState();
  Object.assign(state.repos["acme/shop-app"]?.issues[42] ?? {}, { prs: [{ number: 142, isDraft: true, createdAt: ago(9), commits: [{ oid: sha("42a"), at: ago(9), contexts: [] }] }] });
  await open("/?task=acme/shop-app/42", { state });
  await expect(page.getByRole("group", { name: "Chuyển sang" }).getByRole("button")).toHaveText(["Blocked"]);
});

test("fouls from reviews lead to the pull request", async ({ open, page }) => {
  const state = mockupState();
  const reviewed = (seed: string, minutes: number) => ({ oid: sha(seed), at: ago(minutes), contexts: [{ name: "test", conclusion: "SUCCESS", at: ago(minutes) }, { context: "courtside/review", state: "FAILURE", at: ago(minutes - 1) }] });
  Object.assign(state.repos["acme/shop-app"]?.issues[57]?.prs?.[0] ?? {}, { commits: [reviewed("57a", 60), reviewed("57b", 30)] });
  await open("/", { state });
  const line = page.getByRole("complementary").getByRole("listitem").filter({ hasText: "#57" });
  await expect(line).toContainText("Đăng nhập bằng Google (Bị yêu cầu sửa)");
  await expect(line.getByRole("link")).toHaveAttribute("href", "https://github.com/acme/shop-app/pull/157");
});

test("selecting text past the edge does not close the panel, a click outside does", async ({ open, page }) => {
  // Safari has no `closedby`, so the page has to decide by itself.
  await page.addInitScript(() => delete (HTMLDialogElement.prototype as { closedBy?: unknown }).closedBy);
  await page.addInitScript(() => new MutationObserver(() => document.querySelectorAll("dialog[closedby]").forEach((d) => d.removeAttribute("closedby"))).observe(document, { subtree: true, childList: true, attributes: true }));
  await open("/?task=acme/orders-api/18");
  const answer = page.getByLabel("Câu trả lời của bạn");
  await answer.fill("Khách chịu phí.");
  const box = await answer.boundingBox();
  await page.mouse.move((box?.x ?? 0) + 60, (box?.y ?? 0) + 15);
  await page.mouse.down();
  await page.mouse.move(100, 300);
  await page.mouse.up();
  await expect(answer).toHaveValue("Khách chịu phí.");
  await page.mouse.click(100, 300);
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("filters live in the address and survive a reload", async ({ open, page }) => {
  await open("/projects");
  await page.getByRole("link", { name: "Shop App" }).click();
  await expect(page).toHaveURL(/\/board\?project=shop-app$/);
  await page.getByRole("button", { name: "P0" }).click();
  await expect(page.locator(".card")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".card")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Shop App" })).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page.getByRole("table")).toBeVisible();
});

test("the browser's Back button closes the panel", async ({ open, page }) => {
  await open();
  await page.getByRole("link", { name: /Sửa tổng tiền/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator(".court")).toBeVisible();
});

for (const motion of ["no-preference", "reduce"] as const) {
  test(`a player ${motion === "reduce" ? "jumps" : "slides"} to its new zone with motion set to ${motion}`, async ({ open, page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(() => {
      const seen: number[] = [];
      Object.assign(window, { seen });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        seen.push(Number((options as KeyframeAnimationOptions).duration));
        return animate.call(this, frames, options);
      };
    });
    const { world } = await open();
    await expect(page.locator(".court")).toBeVisible();
    world.write((s) => Object.assign(s.repos["acme/shop-app"]?.issues[42] ?? {}, { prs: [{ number: 142, createdAt: ago(1), commits: [{ oid: sha("42a"), at: ago(1), contexts: [] }] }] }));
    await page.getByRole("button", { name: "Cập nhật" }).click();
    await expect(page.getByRole("region", { name: "Chờ review" }).getByRole("link", { name: /Sửa tổng tiền/ })).toBeVisible();
    const durations = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    if (motion === "reduce") expect(durations).toEqual([]);
    else {
      expect(durations).toHaveLength(1);
      expect(durations[0]).toBeLessThan(400);
    }
  });
}

test("speaks English when the config says so", async ({ open, page }) => {
  await open("/", { language: "en" });
  await expect(page.getByRole("complementary", { name: "Needs you (4)" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Court · Courtside");
});

test("the panel names the agent, and a waiting agent is listed after Blocked", async ({ open, page }) => {
  await open("/", { ao: true, agents: { sessions: [{ id: "s2", harness: "codex", status: "needs_input", issueId: "acme/shop-app#42", activity: { lastActivityAt: ago(3) } }] } });
  const needs = page.getByRole("complementary", { name: "Cần bạn (5)" });
  await expect(needs.getByRole("listitem").nth(0)).toContainText("API #18");
  await expect(needs.getByRole("listitem").nth(1)).toContainText("SHOP #42");
  await needs.getByRole("listitem").nth(1).getByRole("link").click();
  await expect(page.getByRole("dialog")).toContainText(/codex.*3 phút/);
  await expectAccessible(page);
});

test("the board says so when agent-orchestrator does not answer", async ({ open, page }) => {
  await open("/", { ao: true });
  await expect(page.getByText(/Không đọc được agent-orchestrator/)).toBeVisible();
  await expect(page.locator(".p")).toHaveCount(5);
  await expectAccessible(page);
});

test("the bench marks what to run next", async ({ open, page }) => {
  await open("/", { limits: { running_tasks: 5 } });
  const bench = page.getByRole("region", { name: "Dự bị · Ready" }).getByRole("listitem");
  await expect(bench).toHaveCount(4);
  await expect(bench.filter({ hasText: "Nên chạy" })).toHaveText([/SHOP #45/, /API #20/]);
});
