import { ago, sessionId, type FakeSession } from "../fixtures/world.ts";
import { expect, test } from "./app.ts";

/** Saves the pictures in docs/screenshots. Runs only with UPDATE_SCREENSHOTS=1, because pixels differ between systems. */
test.skip(!process.env["UPDATE_SCREENSHOTS"], "only when asked");
// The street needs the graphics card, which test browsers leave alone.
test.use({ launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])] } });

const at = (minutes: number): number => Date.parse(ago(minutes));
const sessions = (path: (id: string) => string): FakeSession[] => [
  { sessionId: sessionId(1), name: "Sửa giỏ hàng #42", cwd: path("shop-app"), status: "waiting", waitingFor: "permission prompt", startedAt: at(130) },
  { sessionId: sessionId(2), name: "Viết test đơn hàng", cwd: path("orders-api"), status: "busy", startedAt: at(20) },
  { sessionId: sessionId(3), name: "Trang bảng giá", cwd: path("landing-web"), status: "busy", startedAt: at(5) },
];

for (const [name, path, ready] of [
  ["street", "/", '[data-scene="ready"]'],
  ["board", "/board", ".card"],
  ["season", "/projects", "table"],
  ["task", "/?task=acme/orders-api/18", ".controls"],
] as const) {
  test(`picture of ${name}`, async ({ open, page }, info) => {
    await page.addInitScript((mode) => localStorage.setItem("courtside.street", mode), name === "task" ? "hidden" : "still");
    await open(path, name === "street" ? { sessions } : {});
    await expect(page.locator(ready).first()).toBeVisible({ timeout: 20_000 });
    if (name === "street") await expect(page.locator(".work .face img").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `docs/screenshots/${name}-${info.project.name.replace(" ", "-")}.png`, fullPage: name !== "task", animations: "disabled" });
  });
}
