import { readFile } from "node:fs/promises";
import type { Message } from "../core/types.ts";
import { exec } from "./exec.ts";

export type MemoryLevel = "normal" | "warning" | "critical" | "low" | "unknown";

export interface MemoryReading {
  /** What people see. Percentages stay out of the UI: they do not match Activity Monitor. */
  level: MemoryLevel;
  /** Enough memory to start a heavy job. Numbers that cannot be read never block. */
  enough: boolean;
  freePercent: number | null;
  warnings: Message[];
}

export interface MemorySources {
  platform: NodeJS.Platform;
  /** Output of a system command, or null when it fails. */
  run: (file: string, args: string[]) => Promise<string | null>;
  readText: (path: string) => Promise<string | null>;
}

export const systemSources: MemorySources = {
  platform: process.platform,
  run: async (file, args) => {
    const result = await exec(file, args, { timeoutMs: 5000 });
    return result.code === 0 ? result.stdout : null;
  },
  readText: (path) => readFile(path, "utf8").catch(() => null),
};

const unreadable = (source: string): Message => ({ code: "memory.unreadable", params: { source } });

async function readMac(minFree: number, { run }: MemorySources): Promise<MemoryReading> {
  const [levelText, quiet] = await Promise.all([run("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"]), run("/usr/bin/memory_pressure", ["-Q"])]);
  const pressure = { "1": "normal", "2": "warning", "4": "critical" }[levelText?.trim() ?? ""] as MemoryLevel | undefined;
  const percent = /free percentage:\s*(\d+)%/i.exec(quiet ?? "")?.[1];
  const freePercent = percent === undefined ? null : Number(percent);
  const warnings = [...(pressure ? [] : [unreadable("kern.memorystatus_vm_pressure_level")]), ...(freePercent === null ? [unreadable("memory_pressure -Q")] : [])];
  return {
    level: pressure ?? "unknown",
    enough: (pressure === undefined || pressure === "normal") && (freePercent === null || freePercent >= minFree),
    freePercent,
    warnings,
  };
}

async function readLinux(minFree: number, { readText }: MemorySources): Promise<MemoryReading> {
  const text = (await readText("/proc/meminfo")) ?? "";
  const field = (name: string): number => Number(new RegExp(`^${name}:\\s*(\\d+)`, "m").exec(text)?.[1] ?? NaN);
  const freePercent = (field("MemAvailable") / field("MemTotal")) * 100;
  if (!Number.isFinite(freePercent)) return { level: "unknown", enough: true, freePercent: null, warnings: [unreadable("MemAvailable")] };
  const enough = freePercent >= minFree;
  return { level: enough ? "normal" : "low", enough, freePercent: Math.round(freePercent), warnings: [] };
}

export function readMemory(minFree: number, sources: MemorySources = systemSources): Promise<MemoryReading> {
  return sources.platform === "darwin" ? readMac(minFree, sources) : readLinux(minFree, sources);
}
