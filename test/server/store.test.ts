import { expect, it, vi } from "vitest";
import type { MemoryReading } from "../../src/adapters/memory.ts";
import { Store } from "../../src/server/store.ts";
import { createWorld } from "../fixtures/world.ts";

let measured: (reading: MemoryReading) => void = () => undefined;
vi.mock("../../src/adapters/memory.ts", () => ({ readMemory: () => new Promise<MemoryReading>((resolve) => (measured = resolve)) }));

it("a refresh that ends while memory is being read does not leave the page with old news", async () => {
  const world = createWorld({ state: { loggedOut: true, repos: { "acme/shop-app": { issues: {} } } } });
  for (const key of ["COURTSIDE_HOME", "FAKE_GH_STATE", "PATH"]) vi.stubEnv(key, world.env[key] ?? "");
  const store = new Store("setup");
  try {
    const answer = store.state();
    await store.refresh(); // The one that `state` has just started
    measured({ level: "normal", enough: true, freePercent: 50, warnings: [] });
    // The page asks again soon only while `refreshing`, so an answer without it must be complete.
    expect(await answer).toMatchObject({ refreshing: false, problem: { code: "error.gh_auth" } });
  } finally {
    store.close();
    vi.unstubAllEnvs();
  }
});
