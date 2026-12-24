import { describe, expect, it } from "vitest";
import { parseConfig, SAMPLE_CONFIG } from "../../src/core/config.ts";
import { autoLimits, type Machine } from "../../src/core/limits.ts";

const machine = (memoryGb: number, cores: number): Machine => ({ memoryGb, cores });

describe("limits that follow the machine and the AI plan", () => {
  it.each([
    // memory, cores -> tasks at once, heavy jobs, free memory in percent
    [8, 8, 1, 1, 38],
    [16, 8, 3, 1, 19],
    [24, 12, 5, 1, 13],
    [32, 10, 5, 2, 9],
    [64, 16, 5, 4, 5],
    [64, 4, 5, 1, 5], // Much memory but few cores
    [2, 1, 1, 1, 40],
    [15.6, 8, 3, 1, 19], // Linux counts a little less than what was bought
    [31.2, 16, 5, 2, 10],
  ])("%d GB and %d cores", (memory, cores, running, heavy, free) =>
    expect(autoLimits(machine(memory, cores), "large")).toEqual({ running_tasks: running, heavy_jobs: heavy, min_free_memory_percent: free }));

  it("a smaller AI plan lowers the tasks at once, not what the machine can build", () => {
    const big = machine(64, 16);
    expect(["small", "medium", "large"].map((plan) => autoLimits(big, plan as "small").running_tasks)).toEqual([1, 3, 5]);
    expect(autoLimits(big, "small").heavy_jobs).toBe(4);
    expect(autoLimits(machine(8, 8), "large").running_tasks).toBe(1);
  });
});

describe("auto in the config", () => {
  const read = (text: string, on = machine(64, 16)) => {
    const result = parseConfig(text, on);
    return result.ok ? result.config.limits : result.problems.map((p) => [p.code, p.field, p.line]);
  };
  it("the sample gives each machine its own limits", () => {
    expect(read(SAMPLE_CONFIG)).toMatchObject({ running_tasks: 1, heavy_jobs: 4, min_free_memory_percent: 5 });
    expect(read(SAMPLE_CONFIG, machine(8, 8))).toMatchObject({ running_tasks: 1, heavy_jobs: 1, min_free_memory_percent: 38 });
    expect(read(SAMPLE_CONFIG.replace("ai_plan: small", "ai_plan: medium"))).toMatchObject({ running_tasks: 3 });
  });
  it("a number always wins over auto", () => expect(read(SAMPLE_CONFIG.replace("heavy_jobs: auto", "heavy_jobs: 2"))).toMatchObject({ heavy_jobs: 2, min_free_memory_percent: 5 }));
  it("asks for the plan only when it is needed, and never guesses it", () => {
    const without = SAMPLE_CONFIG.replace(/^ai_plan.*\n/m, "");
    expect(read(without)).toEqual([["config.missing", "ai_plan", 2]]);
    expect(read(without.replace("running_tasks: auto", "running_tasks: 2"))).toMatchObject({ running_tasks: 2 });
    expect(read(SAMPLE_CONFIG.replace("ai_plan: small", "ai_plan: huge"))).toEqual([["config.invalid", "ai_plan", 3]]);
  });
  it("a limit that does not depend on the machine must be a number", () =>
    expect(read(SAMPLE_CONFIG.replace("review_queue: 3", "review_queue: auto"))).toEqual([["config.invalid", "limits.review_queue", expect.any(Number)]]));
});
