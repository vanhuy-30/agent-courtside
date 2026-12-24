import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { HeavyStatus } from "../../src/adapters/heavy.ts";
import type { World } from "../fixtures/world.ts";
import { json, start, until, type Output } from "./program.ts";

export const node = (code: string): string[] => [process.execPath, "-e", code];
/** Real processes. Memory is ignored except in the memory tests. */
export const run = (world: World, command: string[], ...flags: string[]) => start(world, ["run", "--ignore-memory", ...flags, "--", ...command]);
export const locks = (world: World): Promise<HeavyStatus> => json<HeavyStatus>(world, "locks");

/** Starts a job that holds the lock until `release` is called. */
export async function hold(world: World): Promise<{ pid: number; childPid: number; kill: () => void; release: () => Promise<Output> }> {
  const mark = join(world.root, "holder");
  const job = run(world, node(`require("fs").writeFileSync(${JSON.stringify(mark)},String(process.pid));setTimeout(()=>{},20000)`));
  await until(() => existsSync(mark) && readFileSync(mark, "utf8") !== "", "the holder");
  return {
    pid: job.child.pid as number,
    childPid: Number(readFileSync(mark, "utf8")),
    kill: () => job.child.kill("SIGKILL"),
    release: () => {
      job.child.kill("SIGTERM");
      return job.done;
    },
  };
}
