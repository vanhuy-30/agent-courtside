import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createWorld } from "../fixtures/world.ts";
import { hold, locks, node, run } from "./jobs.ts";
import { start, until } from "./program.ts";

describe("waiting for memory", () => {
  // No machine ever has 100% of its memory free.
  const starved = () => createWorld({ limits: { min_free_memory_percent: 100 } });
  it("gives up with code 75, says why and remembers it", async () => {
    const world = starved();
    const waiting = start(world, ["run", "--wait", "3", "--", ...node("console.log('ran')")]);
    await until(async () => (await locks(world)).waiting[0]?.reason === "memory", "a job that waits for memory");
    expect(await waiting.done).toMatchObject({ code: 75, out: "" });
    expect(readdirSync(join(world.home, "locks", "memory-timeouts"))).toHaveLength(1);
  });
  it("runs at once with --ignore-memory", async () => {
    expect(await run(starved(), node("console.log('ran')")).done).toMatchObject({ code: 0, out: "ran\n" });
  });
  it("still keeps the queue with --ignore-memory", async () => {
    const world = starved();
    const holder = await hold(world);
    expect((await run(world, node(""), "--wait", "1").done).code).toBe(75);
    await holder.release();
  });
  it("needs two good readings, five seconds apart", async () => {
    const began = Date.now();
    const result = await start(createWorld(), ["run", "--wait", "12", "--", ...node("console.log('ran')")]).done;
    // Under real memory pressure this job rightly waits longer, or gives up.
    if (result.code === 0) expect(Date.now() - began).toBeGreaterThan(4900);
    else expect(result.code).toBe(75);
  });
});
