import { spawn, type ChildProcess } from "node:child_process";
import { inject } from "vitest";
import type { World } from "../fixtures/world.ts";

export interface Output {
  code: number | null;
  signal: NodeJS.Signals | null;
  out: string;
  err: string;
}

export function start(world: World, args: string[], options: { cwd?: string; input?: string; env?: NodeJS.ProcessEnv } = {}): { child: ChildProcess; done: Promise<Output> } {
  const child = spawn(process.execPath, [inject("program"), ...args], { cwd: options.cwd ?? world.root, env: { ...world.env, ...options.env }, stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (d: Buffer) => (out += d.toString()));
  child.stderr.on("data", (d: Buffer) => (err += d.toString()));
  child.stdin.end(options.input ?? "");
  return { child, done: new Promise((resolve) => child.on("close", (code, signal) => resolve({ code, signal, out, err }))) };
}

export const courtside = (world: World, ...args: string[]): Promise<Output> => start(world, args).done;

export async function json<T>(world: World, ...args: string[]): Promise<T> {
  const { out, err } = await courtside(world, ...args, "--json");
  if (!out) throw new Error(err);
  return JSON.parse(out) as T;
}

export const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function until(check: () => boolean | Promise<boolean>, what: string, timeoutMs = 10_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(50);
  }
}
