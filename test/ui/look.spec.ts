import { expect, test } from "./app.ts";

/** Saves the pictures in docs/screenshots. Runs only with UPDATE_SCREENSHOTS=1, because pixels differ between systems. */
test.skip(!process.env["UPDATE_SCREENSHOTS"], "only when asked");

for (const [name, path, ready] of [
  ["court", "/", ".p"],
  ["board", "/board", ".card"],
  ["season", "/projects", "table"],
  ["task", "/?task=acme/orders-api/18", ".controls"],
] as const) {
  test(`picture of ${name}`, async ({ open, page }, info) => {
    await open(path);
    await expect(page.locator(ready).first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `docs/screenshots/${name}-${info.project.name.replace(" ", "-")}.png`, fullPage: name !== "task", animations: "disabled" });
  });
}
