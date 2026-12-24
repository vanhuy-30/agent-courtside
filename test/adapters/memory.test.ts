import { describe, expect, it } from "vitest";
import { readMemory, type MemorySources } from "../../src/adapters/memory.ts";

const mac = (level: string | null, percent: string | null): MemorySources => ({
  platform: "darwin",
  run: async (file) => (file.endsWith("sysctl") ? level && `${level}\n` : percent && `The system has 17179869184 (1048576 pages with a page size of 16384).\nSystem-wide memory free percentage: ${percent}%\n`),
  readText: async () => null,
});
const linux = (text: string | null): MemorySources => ({ platform: "linux", run: async () => null, readText: async () => text });

describe("memory on macOS", () => {
  it.each([
    ["1", "50", "normal", true],
    ["1", "20", "normal", true],
    ["1", "19", "normal", false],
    ["2", "36", "warning", false],
    ["4", "60", "critical", false],
  ])("level %s with %s%% free is %s, enough: %s", async (level, percent, name, enough) => {
    expect(await readMemory(20, mac(level, percent))).toMatchObject({ level: name, enough, warnings: [] });
  });
  it("skips a number it cannot read and says so", async () => {
    expect(await readMemory(20, mac(null, "50"))).toMatchObject({ level: "unknown", enough: true, warnings: [{ code: "memory.unreadable" }] });
    expect(await readMemory(20, mac(null, "10"))).toMatchObject({ enough: false });
    expect(await readMemory(20, mac("1", null))).toMatchObject({ enough: true, freePercent: null });
    expect(await readMemory(20, mac("2", null))).toMatchObject({ enough: false });
  });
  it("never blocks when nothing can be read", async () => {
    const reading = await readMemory(20, mac(null, null));
    expect(reading).toMatchObject({ level: "unknown", enough: true });
    expect(reading.warnings).toHaveLength(2);
  });
});

describe("memory on Linux", () => {
  const info = (available: number) => `MemTotal:       16000000 kB\nMemFree:          100000 kB\nMemAvailable:   ${available} kB\n`;
  it("compares MemAvailable with the limit", async () => {
    expect(await readMemory(20, linux(info(8_000_000)))).toMatchObject({ level: "normal", enough: true, freePercent: 50 });
    expect(await readMemory(20, linux(info(1_600_000)))).toMatchObject({ level: "low", enough: false, freePercent: 10 });
  });
  it.each([null, "", "MemTotal: 1 kB"])("does not block when it cannot be read", async (text) => {
    expect(await readMemory(20, linux(text))).toMatchObject({ level: "unknown", enough: true, warnings: [{ code: "memory.unreadable" }] });
  });
});

it("reads this machine", async () => {
  const reading = await readMemory(20);
  if (process.platform === "darwin") expect(["normal", "warning", "critical"]).toContain(reading.level);
  expect(reading.freePercent).toBeGreaterThan(0);
  expect(reading.warnings).toEqual([]);
});
