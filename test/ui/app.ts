import { AxeBuilder } from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";
import type { World, WorldOptions } from "../fixtures/world.ts";
import { serve, type Running } from "./server.ts";

export interface App extends Running {
  page: Page;
  github: (number: number, repo?: string) => ReturnType<World["read"]>["repos"][string]["issues"][string];
}

/** `open` starts a server of its own for the test, and stops it afterwards. */
export const test = base.extend<{ open: (path?: string, options?: WorldOptions) => Promise<App> }>({
  open: async ({ page }, use) => {
    const servers: Running[] = [];
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      // The browser reports a refused write by itself. Tests check those on purpose.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) problems.push(message.text());
    });
    await use(async (path = "/", options = {}) => {
      const server = await serve(options);
      servers.push(server);
      await page.goto(server.url + path);
      return {
        ...server,
        page,
        github: (number, repo = "acme/shop-app") => {
          const issue = server.world.read().repos[repo]?.issues[number];
          if (!issue) throw new Error(`no issue ${number}`);
          return issue;
        },
      };
    });
    await Promise.all(servers.map((s) => s.stop()));
    expect(problems).toEqual([]);
  },
});

export async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary}`).join(" | ")}`)).toEqual([]);
}

export async function expectNoSideways(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

export { expect };
