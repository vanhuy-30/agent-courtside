import { describe, expect, it } from "vitest";
import { createWorld } from "../fixtures/world.ts";
import { hold, locks, node, run } from "./jobs.ts";
import { courtside, until } from "./program.ts";

describe("the wrapped command", () => {
  it("keeps its output and exit code", async () => {
    const result = await run(createWorld(), node("console.log('to out');console.error('to err');process.exit(42)")).done;
    expect(result).toMatchObject({ code: 42, out: "to out\n", err: "to err\n" });
  });
  it("gets its arguments untouched, without a shell", async () => {
    const odd = ["a b", "$HOME", "*", "; echo no", "--json", "--"];
    const result = await run(createWorld(), [...node("console.log(JSON.stringify(process.argv.slice(1)))"), "--", ...odd]).done;
    expect(JSON.parse(result.out)).toEqual(odd);
  });
  it.each(["SIGTERM", "SIGINT", "SIGHUP"] as const)("receives %s and can finish on its own terms", async (signal) => {
    const world = createWorld();
    const job = run(world, node(`process.on("${signal}",()=>{console.log("got it");process.exit(9)});console.log("up");setInterval(()=>{},1000)`));
    await new Promise((resolve) => job.child.stdout?.once("data", resolve));
    job.child.kill(signal);
    expect(await job.done).toMatchObject({ code: 9, out: "up\ngot it\n" });
    expect((await locks(world)).running).toEqual([]);
  });
  it("passes on death by signal", async () => {
    const result = await run(createWorld(), node(`process.kill(process.pid,"SIGTERM");setInterval(()=>{},1000)`)).done;
    expect(result).toMatchObject({ code: null, signal: "SIGTERM" });
  });
  it("reports a command that does not exist", async () => {
    const result = await run(createWorld(), ["no-such-program"]).done;
    expect(result.code).toBe(127);
    expect(result.err).toContain("no-such-program");
  });
  it("leaves the queue when stopped while waiting", async () => {
    const world = createWorld();
    const holder = await hold(world);
    const waiter = run(world, node(""));
    await until(async () => (await locks(world)).waiting.length === 1, "the waiter");
    waiter.child.kill("SIGTERM");
    expect((await waiter.done).code).toBe(143);
    expect((await locks(world)).waiting).toEqual([]);
    await holder.release();
  });
  it("needs a command", async () => {
    expect((await courtside(createWorld(), "run", "echo", "hi")).code).toBe(2);
    expect((await courtside(createWorld(), "run", "--")).code).toBe(2);
  });
});
