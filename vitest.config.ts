import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // The end-to-end tests run the bundle, so it is built once first.
    globalSetup: "test/build-once.ts",
    testTimeout: 30_000,
  },
});
