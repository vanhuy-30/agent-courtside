import { defineConfig } from "@playwright/test";

const desktop = { width: 1440, height: 1000 };
const mobile = { width: 390, height: 844 };

export default defineConfig({
  testDir: "test/ui",
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "list",
  use: { browserName: "chromium", trace: "retain-on-failure" },
  projects: [
    { name: "desktop light", use: { viewport: desktop, colorScheme: "light" }, testIgnore: /street/ },
    { name: "desktop dark", use: { viewport: desktop, colorScheme: "dark" }, testMatch: /look|pages/ },
    { name: "mobile light", use: { viewport: mobile, colorScheme: "light", hasTouch: true }, testMatch: /look|pages|states|sessions|draft/ },
    { name: "mobile dark", use: { viewport: mobile, colorScheme: "dark", hasTouch: true }, testMatch: /look|pages/ },
    // Drawing the street without a graphics card takes the whole machine, so it waits until the others are done.
    { name: "street", use: { viewport: { width: 900, height: 700 }, colorScheme: "light" }, testMatch: /street/, dependencies: ["desktop light", "desktop dark", "mobile light", "mobile dark"] },
  ],
});
