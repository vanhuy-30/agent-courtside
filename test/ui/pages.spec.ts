import { ago, body, issue, mockupState, sha, type FakeState } from "../fixtures/world.ts";
import { expect, expectAccessible, expectNoSideways, test } from "./app.ts";

/** Four tasks in every zone, with long titles: the most the court has to hold. */
function crowded(): FakeState {
  const title = "Một tiêu đề rất dài để kiểm tra chữ có đè lên nhau hay không";
  const issues = [1, 2, 3, 4].flatMap((i) => {
    const pr = (n: number, contexts: object[]) => ({ prs: [{ number: 500 + n, createdAt: ago(60), commits: [{ oid: sha(n), at: ago(50), contexts }] }] });
    return [issue(i, title, "doing", 90), issue(1000 + i, title, "doing", 90, pr(1000 + i, [{ name: "t", conclusion: "FAILURE", at: ago(40) }])), issue(20 + i, title, "doing", 90, pr(20 + i, [])), issue(30 + i, title, "doing", 90, pr(30 + i, [{ context: "courtside/review", state: "SUCCESS", at: ago(40) }]))];
  });
  return { repos: { "acme/shop-app": { issues: Object.fromEntries([...issues, issue(5, title, "doing", 95)].map((x) => [x.number, x])) } } };
}

test("every page is accessible and fits the screen", async ({ open }) => {
  const { page, url } = await open();
  for (const [path, landmark] of [["/", ".court"], ["/board", ".board"], ["/projects", "table"], ["/?task=acme/orders-api/18", ".controls"], ["/board?task=acme/shop-app/57", ".controls"]] as const) {
    await page.goto(url + path);
    await expect(page.locator(landmark)).toBeVisible();
    await expectAccessible(page);
    await expectNoSideways(page);
  }
});

test("a full court stays readable and accessible", async ({ open, page }) => {
  await open("/", { state: crowded() });
  await expect(page.locator(".p")).toHaveCount(16);
  await expect(page.getByRole("link", { name: "+1 task" })).toHaveAttribute("href", "/board?zone=perimeter");
  await expectAccessible(page);
  const { width } = page.viewportSize() ?? { width: 0 };
  for (const w of width > 1000 ? [1440, 1200, 1081, 1080, 900, 721] : [720, 390, 320]) {
    await page.setViewportSize({ width: w, height: 1000 });
    await expectNoSideways(page);
    const overlaps = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll(".p, .zone")].map((e) => ({ name: e.textContent, box: e.getBoundingClientRect() }));
      const court = document.querySelector(".court")?.getBoundingClientRect() as DOMRect;
      const outside = boxes.filter(({ box }) => box.left < court.left - 1 || box.right > court.right + 1 || box.bottom > court.bottom + 1).map((b) => `${b.name} leaves the court`);
      const pairs = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.box.left < b.box.right - 1 && b.box.left < a.box.right - 1 && a.box.top < b.box.bottom - 1 && b.box.top < a.box.bottom - 1).map((b) => `${a.name} over ${b.name}`));
      return [...outside, ...pairs];
    });
    expect(overlaps, `at ${w} px`).toEqual([]);
  }
});

test("+n opens the board with only that zone", async ({ open, page }) => {
  await open("/", { state: crowded() });
  await page.getByRole("link", { name: "+1 task" }).click();
  await expect(page.locator(".card")).toHaveCount(5);
  await expect(page.locator(".card").first()).toBeInViewport();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Mọi khu vực" }).click();
  await expect(page.locator(".card")).toHaveCount(17);
  await expect(page).toHaveURL(/\/board$/);
});

test("the panel shows a scope exactly as it is written", async ({ open, page }) => {
  const state = mockupState();
  const target = state.repos["acme/shop-app"]?.issues[45];
  if (!target) throw new Error("no issue 45");
  target.body = body("lib/**/cart/**\n- src/**, test/**\n- **chỉ** đọc\n  dòng nối tiếp\n\n1. một\n2. hai");
  await open("/?task=acme/shop-app/45", { state });
  const items = page.locator(".markdown ul").first().getByRole("listitem");
  await expect(items).toHaveText(["lib/**/cart/**", "src/**, test/**", "chỉ đọc dòng nối tiếp"]);
  await expect(items.locator("strong")).toHaveText(["chỉ"]);
  await expect(page.locator(".markdown ol").getByRole("listitem")).toHaveText(["một", "hai"]);
});

test("issue text is shown as text and only opens web links", async ({ open, page }) => {
  const state = mockupState();
  const hostile = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script> [bad](javascript:alert(1)) [good](https://example.com/a) <b>bold</b> <!-- hidden order -->';
  const target = state.repos["acme/shop-app"]?.issues[45];
  if (!target) throw new Error("no issue 45");
  target.body = body("src/**", { goal: hostile });
  target.title = '<img src=x onerror="window.hacked=1">';
  await open("/?task=acme/shop-app/45", { state });
  const panel = page.getByRole("dialog");
  await expect(panel.getByText('onerror="window.hacked=1"').first()).toBeVisible();
  await expect(panel.getByText("<!-- hidden order -->")).toBeVisible();
  await expect(panel.locator("img, script, b")).toHaveCount(0);
  await expect(panel.getByRole("link", { name: "good" })).toHaveAttribute("href", "https://example.com/a");
  expect(await panel.locator("a").evaluateAll((links) => links.filter((a) => !/^https?:/.test((a as HTMLAnchorElement).href)).length)).toBe(0);
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});
