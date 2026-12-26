/** How earlier sessions turned out, as far as GitHub can tell. It never knows what they cost in tokens. */
import type { Task } from "./types.ts";

export const MODELS = ["default", "haiku", "sonnet", "opus"] as const;
export type Model = (typeof MODELS)[number];
export const EFFORTS = ["default", "low", "medium", "high", "xhigh"] as const;
export type Effort = (typeof EFFORTS)[number];
export const KINDS = ["feature", "fix", "docs", "chore", "review"] as const;
export type Kind = (typeof KINDS)[number];

/** One session that was opened from Courtside. */
export interface Launch {
  at: string;
  projectId: string;
  /** `owner/repo#12`, `source:id/task`, or null for a request that was typed in. */
  key: string | null;
  /** For `claude attach`. */
  session: string | null;
  kind: Kind;
  size: "s" | "m";
  risky: boolean;
  model: Model;
  effort: Effort;
  /** Failed checks and requested changes, or null when no pull request was seen. */
  fouls: number | null;
  done: boolean;
}

export interface Score {
  size: "s" | "m";
  risky: boolean;
  model: Model;
  done: number;
  /** Finished without a single foul. */
  clean: number;
}

/** Notes what the board says about earlier launches. Returns the same list when there is no news. */
export function followLaunches(launches: readonly Launch[], tasks: readonly Task[]): readonly Launch[] {
  const byRef = new Map(tasks.map((t) => [t.ref, t]));
  let changed = false;
  const next = launches.map((l, i) => {
    const task = l.key === null || l.done || l.kind === "review" ? undefined : byRef.get(l.key);
    // A task that was given again belongs to the newest session.
    if (!task || launches.slice(i + 1).some((other) => other.key === l.key && other.kind !== "review")) return l;
    const fouls = task.pr ? Math.max(l.fouls ?? 0, task.pr.fouls) : l.fouls;
    const done = task.status === "done";
    if (fouls === l.fouls && done === l.done) return l;
    changed = true;
    return { ...l, fouls, done };
  });
  return changed ? next : launches;
}

export function scoresOf(launches: readonly Launch[]): Score[] {
  const scores = new Map<string, Score>();
  for (const { kind, size, risky, model, fouls, done } of launches) {
    if (!done || fouls === null || kind === "review" || model === "default") continue;
    const key = [size, risky, model].join();
    const score = scores.get(key) ?? { size, risky, model, done: 0, clean: 0 };
    scores.set(key, { ...score, done: score.done + 1, clean: score.clean + (fouls === 0 ? 1 : 0) });
  }
  return [...scores.values()];
}
