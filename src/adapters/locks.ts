/**
 * A machine-wide queue made of ticket files, shared by every Courtside process.
 *
 * Each process creates one numbered ticket and may run while fewer than `capacity`
 * live tickets have a lower number. Nobody takes a lock over from anyone else, so two
 * processes that clean up the same dead ticket cannot both win because of it.
 *
 * Why two runners can never exceed the capacity: a process looks at the queue only after
 * its ticket is on disk. If a lower ticket is not visible at that moment, it was created
 * later, and its owner then sees the higher number and draws a new ticket (see `draw`).
 */
import { linkSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { ensureDir } from "./home.ts";
import { pidExists, processStart } from "./process-info.ts";

export type TicketState = "queued" | "memory" | "running";

export interface Ticket {
  id: string;
  number: number;
  pid: number;
  processStart: string | null;
  command: string[];
  cwd: string;
  createdAt: string;
  state: TicketState;
  /** When the current state began. */
  stateSince: string;
}

const NAME = /^ticket-(\d{17})\.json$/;
const fileName = (number: number): string => `ticket-${String(number).padStart(17, "0")}.json`;

export class TicketQueue {
  readonly dir: string;
  /** Tickets whose start time was checked recently, to avoid running `ps` on every poll. */
  private readonly verified = new Map<string, number>();

  constructor(dir: string) {
    this.dir = ensureDir(dir);
  }

  private numbers(): number[] {
    // Two scans: a file system may skip an entry while others are being deleted.
    const names = new Set([...readdirSync(this.dir), ...readdirSync(this.dir)]);
    return [...names]
      .map((f) => NAME.exec(f)?.[1])
      .filter((n): n is string => n !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
  }

  private read(number: number): Ticket | null {
    try {
      return JSON.parse(readFileSync(join(this.dir, fileName(number)), "utf8")) as Ticket;
    } catch {
      return null;
    }
  }

  private isAlive(ticket: Ticket): boolean {
    if (!pidExists(ticket.pid)) return false;
    if (Date.now() - (this.verified.get(ticket.id) ?? 0) < 5000) return true;
    const start = processStart(ticket.pid);
    // Without proof that the PID was reused, treat the owner as alive.
    if (start !== null && ticket.processStart !== null && start !== ticket.processStart) return false;
    this.verified.set(ticket.id, Date.now());
    return true;
  }

  private remove(number: number): void {
    try {
      unlinkSync(join(this.dir, fileName(number)));
    } catch {
      // Already gone.
    }
  }

  private write(ticket: Ticket): string {
    const temporary = join(this.dir, `tmp-${randomUUID()}`);
    writeFileSync(temporary, JSON.stringify(ticket), { mode: 0o600 });
    return temporary;
  }

  /** Live tickets in queue order. Dead ones are deleted on the way. */
  list(): Ticket[] {
    return this.numbers().flatMap((number) => {
      const ticket = this.read(number);
      if (!ticket) return [];
      if (this.isAlive(ticket)) return [ticket];
      this.remove(number);
      return [];
    });
  }

  /** Puts a ticket at the end of the queue. */
  draw(command: string[], cwd: string): Ticket {
    const now = new Date().toISOString();
    const base = { id: randomUUID(), pid: process.pid, processStart: processStart(process.pid), command, cwd, createdAt: now, state: "queued" as const, stateSince: now };
    for (;;) {
      // The clock keeps numbers from being reused after their ticket is deleted.
      const number = Math.max((this.numbers().at(-1) ?? 0) + 1, Date.now() * 1000);
      const ticket: Ticket = { ...base, number };
      const temporary = this.write(ticket);
      try {
        // link() fails if the name exists, and the file is complete the moment it appears.
        linkSync(temporary, join(this.dir, fileName(number)));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
        throw error;
      } finally {
        unlinkSync(temporary);
      }
      if (this.numbers().at(-1) === number) return ticket;
      // Someone drew a higher number first and may already be running: go behind them.
      this.remove(number);
    }
  }

  /** Live tickets ahead of this one. */
  ahead(ticket: Ticket): Ticket[] {
    return this.list().filter((t) => t.number < ticket.number);
  }

  update(ticket: Ticket, state: TicketState): void {
    if (ticket.state === state) return;
    ticket.state = state;
    ticket.stateSince = new Date().toISOString();
    renameSync(this.write(ticket), join(this.dir, fileName(ticket.number)));
  }

  release(ticket: Ticket): void {
    this.remove(ticket.number);
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs `work` while no other Courtside process on this machine does the same. */
export async function exclusively<T>(dir: string, name: string, work: () => Promise<T>): Promise<T> {
  const queue = new TicketQueue(join(dir, name));
  const ticket = queue.draw([name], process.cwd());
  const release = (): void => queue.release(ticket);
  process.once("exit", release);
  try {
    while (queue.ahead(ticket).length > 0) await sleep(100);
    return await work();
  } finally {
    release();
    process.off("exit", release);
  }
}
