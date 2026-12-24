/** Limits for `auto` in the config. They follow the machine it runs on and the AI plan the user declared. */
import type { AiPlan, Limits } from "./types.ts";

export interface Machine {
  /** GiB installed. */
  memoryGb: number;
  cores: number;
}

export type AutoLimit = "running_tasks" | "heavy_jobs" | "min_free_memory_percent";

/** Agents that a plan can feed at once without using up its allowance early. An estimate. */
const AGENTS: Record<AiPlan, number> = { small: 1, medium: 3, large: 5 };
export const AI_PLANS = Object.keys(AGENTS) as AiPlan[];

const between = (min: number, value: number, max: number): number => Math.min(max, Math.max(min, value));

export function autoLimits({ memoryGb, cores }: Machine, plan: AiPlan): Pick<Limits, AutoLimit> {
  return {
    // About 4 GB for each agent with its tools, and 4 GB for everything else.
    running_tasks: between(1, Math.round(memoryGb / 4) - 1, AGENTS[plan]),
    // About 16 GB and 4 cores for each build. Systems report slightly less memory than installed.
    heavy_jobs: between(1, Math.min(Math.floor((memoryGb + 2) / 16), Math.floor(cores / 4)), 16),
    // About 3 GB must be free before a build starts.
    min_free_memory_percent: between(5, Math.round((3 / memoryGb) * 100), 40),
  };
}
