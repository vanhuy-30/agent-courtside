import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { constants } from "node:os";
import { join } from "node:path";
import type { Config, Message } from "../core/types.ts";
import { ensureDir, locksDir } from "./home.ts";
import { TicketQueue, type Ticket } from "./locks.ts";
import { readMemory, type MemoryReading } from "./memory.ts";

export const heavyQueue = (): TicketQueue => new TicketQueue(join(locksDir(), "heavy"));

const POLL_MS = 300;
const MEMORY_GAP_MS = 5000;
const MEMORY_COMPLAIN_MS = 5 * 60_000;
const TIMEOUT_MEMORY_MS = 30 * 60_000;
/** Set for the child, so a nested `courtside run` does not wait for its own parent. */
const HOLDER_ENV = "COURTSIDE_RUN_TICKET";

export interface HeavyStatus {
  capacity: number;
  running: Ticket[];
  waiting: (Ticket & { reason: "queue" | "memory" })[];
}

/** Nobody runs and someone waits for memory. Then memory holds up everyone behind them too. */
const memoryHolds = (tickets: readonly Ticket[]): boolean => !tickets.some((t) => t.state === "running") && tickets.some((t) => t.state === "memory");

export function heavyStatus(capacity: number, queue = heavyQueue()): HeavyStatus {
  const tickets = queue.list();
  const starved = memoryHolds(tickets);
  return {
    capacity,
    running: tickets.filter((t) => t.state === "running"),
    waiting: tickets.filter((t) => t.state !== "running").map((t) => ({ ...t, reason: t.state === "memory" || starved ? "memory" : "queue" })),
  };
}

// ---- Remembering jobs that gave up because of memory ----

const timeoutsDir = (): string => ensureDir(join(locksDir(), "memory-timeouts"));

function memoryTimeouts(): string[] {
  return readdirSync(timeoutsDir()).filter((f) => {
    const at = statSync(join(timeoutsDir(), f), { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (Date.now() - at <= TIMEOUT_MEMORY_MS) return true;
    removeTimeout(f);
    return false;
  });
}

function removeTimeout(file: string): void {
  try {
    unlinkSync(join(timeoutsDir(), file));
  } catch {
    // Another process removed it.
  }
}

/** The same command in the same folder is one job, however often an agent tries again. */
const jobKey = (t: Pick<Ticket, "cwd" | "command">): string => createHash("sha256").update(JSON.stringify([t.cwd, t.command])).digest("hex").slice(0, 16);

/** Heavy jobs held up by memory for over five minutes, or that gave up in the last thirty. */
export function memoryStarved(status: HeavyStatus): number {
  const waiting = status.waiting.filter((t) => t.reason === "memory" && Date.now() - Date.parse(t.stateSince) > MEMORY_COMPLAIN_MS);
  return new Set([...waiting.map(jobKey), ...memoryTimeouts()]).size;
}

// ---- Running a job ----

export interface RunOptions {
  command: string[];
  limits: Pick<Config["limits"], "heavy_jobs" | "min_free_memory_percent">;
  waitSeconds: number;
  ignoreMemory: boolean;
  notify: (message: Message) => void;
  memory?: (minFree: number) => Promise<MemoryReading>;
}

export type RunResult = { kind: "exited"; code: number } | { kind: "signalled"; signal: NodeJS.Signals } | { kind: "busy"; reason: Message } | { kind: "not_found" };

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForTurn(queue: TicketQueue, ticket: Ticket, options: RunOptions): Promise<Message | null> {
  const { limits, notify } = options;
  const deadline = Date.now() + options.waitSeconds * 1000;
  const measure = options.memory ?? readMemory;
  let told = "";
  let enoughSince: number | null = null;
  let nextMeasure = 0;
  let busy: Message = { code: "run.busy_memory", params: { level: "unknown" } };
  const tell = (message: Message): void => {
    if (told !== message.code) notify(message);
    told = message.code;
  };

  for (;;) {
    const ahead = queue.ahead(ticket);
    if (ahead.length >= limits.heavy_jobs) {
      queue.update(ticket, "queued");
      enoughSince = null;
      const holder = ahead[0] as Ticket;
      if (memoryHolds(ahead)) busy = { code: "run.busy_memory_queue", params: { count: ahead.length } };
      else busy = { code: "run.busy_queue", params: { command: holder.command.join(" "), pid: holder.pid, since: new Date(holder.stateSince).toLocaleTimeString("en-GB") } };
      tell({ code: busy.code === "run.busy_queue" ? "run.waiting_queue" : "run.waiting_memory_queue", params: busy.params ?? {} });
    } else if (options.ignoreMemory) return null;
    else if (Date.now() >= nextMeasure) {
      const reading = await measure(limits.min_free_memory_percent);
      for (const warning of ticket.state === "memory" ? [] : reading.warnings) notify(warning);
      if (reading.level === "unknown" && reading.freePercent === null) return null;
      queue.update(ticket, "memory");
      nextMeasure = Date.now() + MEMORY_GAP_MS;
      if (!reading.enough) {
        enoughSince = null;
        busy = { code: "run.busy_memory", params: { level: `memory.${reading.level}`, free: reading.freePercent ?? "?" } };
        tell({ code: "run.waiting_memory", params: busy.params ?? {} });
      } else if (enoughSince === null) enoughSince = Date.now();
      else {
        for (const file of memoryTimeouts()) removeTimeout(file);
        return null;
      }
    }
    if (Date.now() >= deadline && enoughSince === null) {
      if (busy.code !== "run.busy_queue") writeFileSync(join(timeoutsDir(), jobKey(ticket)), "");
      return busy;
    }
    const left = deadline - Date.now();
    await sleep(left > 0 ? Math.min(POLL_MS, left) : POLL_MS);
  }
}

function runChild(command: string[], ticket: Ticket | null): Promise<RunResult> {
  return new Promise((resolve) => {
    const [file = "", ...args] = command;
    const child = spawn(file, args, { stdio: "inherit", env: { ...process.env, ...(ticket ? { [HOLDER_ENV]: ticket.id } : {}) } });
    // In a terminal, Ctrl-C already reaches the child, which shares our process group.
    const forward = (signal: NodeJS.Signals): void => {
      if (!(process.stdin.isTTY && (signal === "SIGINT" || signal === "SIGQUIT"))) child.kill(signal);
    };
    const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
    for (const s of signals) process.on(s, forward);
    const finish = (result: RunResult): void => {
      for (const s of signals) process.off(s, forward);
      resolve(result);
    };
    child.on("error", () => finish({ kind: "not_found" }));
    child.on("exit", (code, signal) => finish(signal ? { kind: "signalled", signal } : { kind: "exited", code: code ?? 1 }));
  });
}

export async function runHeavy(options: RunOptions): Promise<RunResult> {
  const queue = heavyQueue();
  const parent = process.env[HOLDER_ENV];
  if (parent && queue.list().some((t) => t.id === parent && t.state === "running")) return runChild(options.command, null);

  const ticket = queue.draw(options.command, process.cwd());
  const release = (): void => queue.release(ticket);
  process.once("exit", release);
  // Until the child runs, a signal only means "stop waiting".
  const quit = (signal: NodeJS.Signals): void => process.exit(128 + (constants.signals[signal] ?? 0));
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const s of signals) process.on(s, quit);
  try {
    const reason = await waitForTurn(queue, ticket, options);
    if (reason) return { kind: "busy", reason };
    queue.update(ticket, "running");
    const running = runChild(options.command, ticket);
    for (const s of signals) process.off(s, quit);
    return await running;
  } finally {
    for (const s of signals) process.off(s, quit);
    release();
    process.off("exit", release);
  }
}
