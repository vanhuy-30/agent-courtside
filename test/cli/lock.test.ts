import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, inject, it } from "vitest";
import { createWorld } from "../fixtures/world.ts";
import { hold, locks, node, run } from "./jobs.ts";
import { until } from "./program.ts";

/** Writes a line when it starts and when it ends. */
const tracked = (log: string, name: string, ms: number) =>
  node(`const fs=require("fs");const w=(e)=>fs.appendFileSync(${JSON.stringify(log)},e+" ${name}\\n");w("start");setTimeout(()=>w("end"),${ms})`);

function mostAtOnce(log: string): { most: number; finished: number } {
  let now = 0;
  let most = 0;
  let finished = 0;
  for (const line of readFileSync(log, "utf8").trim().split("\n")) {
    now += line.startsWith("start") ? 1 : -1;
    finished += line.startsWith("end") ? 1 : 0;
    most = Math.max(most, now);
  }
  return { most, finished };
}

describe("the heavy job lock", () => {
  it("never lets two of ten processes run together", async () => {
    const world = createWorld();
    const log = join(world.root, "jobs.log");
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => run(world, tracked(log, String(i), 150)).done));
    expect(results.map((r) => r.code)).toEqual(Array(10).fill(0));
    expect(mostAtOnce(log)).toEqual({ most: 1, finished: 10 });
    expect(await locks(world)).toMatchObject({ running: [], waiting: [] });
  }, 60_000);

  it("runs up to heavy_jobs at once", async () => {
    const world = createWorld({ limits: { heavy_jobs: 2 } });
    const log = join(world.root, "jobs.log");
    await Promise.all(Array.from({ length: 6 }, (_, i) => run(world, tracked(log, String(i), 700)).done));
    expect(mostAtOnce(log)).toEqual({ most: 2, finished: 6 });
  }, 60_000);

  it("serves waiting processes in the order they came", async () => {
    const world = createWorld();
    const log = join(world.root, "jobs.log");
    const jobs = [run(world, tracked(log, "first", 2500))];
    await until(() => existsSync(log), "the first job");
    for (const [i, name] of ["second", "third", "fourth"].entries()) {
      jobs.push(run(world, tracked(log, name, 50)));
      await until(async () => (await locks(world)).waiting.length === i + 1, `${name} to queue`);
    }
    await Promise.all(jobs.map((j) => j.done));
    expect(readFileSync(log, "utf8").split("\n").filter((l) => l.startsWith("start"))).toEqual(["start first", "start second", "start third", "start fourth"]);
  });

  it("goes on after the holder is killed with SIGKILL", async () => {
    const world = createWorld();
    const holder = await hold(world);
    // Several waiters clean up the same dead ticket.
    const log = join(world.root, "jobs.log");
    const waiters = Array.from({ length: 4 }, (_, i) => run(world, tracked(log, String(i), 100)));
    await until(async () => (await locks(world)).waiting.length === 4, "four waiters");
    holder.kill();
    const results = await Promise.all(waiters.map((w) => w.done));
    process.kill(holder.childPid, "SIGKILL");
    expect(results.map((r) => r.code)).toEqual([0, 0, 0, 0]);
    expect(mostAtOnce(log)).toEqual({ most: 1, finished: 4 });
  });

  it("treats a reused PID as a dead holder", async () => {
    const world = createWorld();
    const dir = join(world.home, "locks", "heavy");
    mkdirSync(dir, { recursive: true });
    const now = new Date().toISOString();
    // This test's own PID is alive, but it did not start at that time.
    writeFileSync(join(dir, "ticket-00000000000000001.json"), JSON.stringify({ id: "x", number: 1, pid: process.pid, processStart: "Thu Jan  1 00:00:00 1970", command: ["old"], cwd: "/", createdAt: now, state: "running", stateSince: now }));
    expect((await run(world, node("")).done).code).toBe(0);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("gives up with code 75 and names the holder", async () => {
    const world = createWorld();
    const holder = await hold(world);
    const late = await run(world, node(""), "--wait", "1").done;
    expect(late.code).toBe(75);
    expect(late.err).toContain(`PID ${holder.pid}`);
    const status = await locks(world);
    expect(status).toMatchObject({ capacity: 1, waiting: [] });
    expect(status.running).toHaveLength(1);
    await holder.release();
  });

  it("does not wait for itself when jobs are nested", async () => {
    const world = createWorld();
    const program = inject("program");
    const result = await run(world, [process.execPath, program, "run", "--wait", "2", "--", ...node("console.log('inner')")]).done;
    expect(result).toMatchObject({ code: 0, out: "inner\n" });
  });
});
