/**
 * Reads agent-orchestrator (AO) through its command line. Experimental: written from the source of
 * v0.16.2 and never run against the real program, so nothing about its answers is taken for granted.
 */
import type { AgentSession } from "../core/agents.ts";
import { CourtsideError } from "./errors.ts";
import { exec } from "./exec.ts";

const TIMEOUT_MS = 10_000;
type Fields = Record<string, unknown>;

export interface AoReview {
  repo: string;
  sha: string;
  result: "pass" | "changes";
  note: string;
}

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const list = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isFields) : []);

async function ao(args: string[]): Promise<unknown> {
  const result = await exec("ao", args, { timeoutMs: TIMEOUT_MS });
  if (result.missing) throw new CourtsideError("error.ao_missing");
  if (result.code !== 0) throw new CourtsideError("error.ao_failed", { detail: result.stderr.trim().split("\n")[0] || `ao ${args.join(" ")}` });
  try {
    return JSON.parse(result.stdout) as unknown;
  } catch {
    throw new CourtsideError("error.ao_failed", { detail: `ao ${args.join(" ")}` });
  }
}

/** The answer is `{ "<key>": [...] }`. A bare list is accepted too. */
const listIn = (answer: unknown, key: string): Fields[] => list(isFields(answer) ? answer[key] : answer);

export async function aoSessions(): Promise<AgentSession[]> {
  return listIn(await ao(["session", "ls", "--json"]), "sessions")
    .filter((s) => text(s["id"]) !== "" && s["isTerminated"] !== true)
    .map((s) => {
      const activity = isFields(s["activity"]) ? s["activity"] : {};
      const last = Date.parse(text(activity["lastActivityAt"]));
      return {
        id: text(s["id"]),
        projectId: text(s["projectId"]),
        issueId: text(s["issueId"]),
        harness: text(s["harness"]),
        status: text(s["status"]) || "unknown",
        branch: text(s["branch"]),
        prUrls: list(s["prs"]).map((p) => text(p["url"])).filter(Boolean),
        // Go writes a time that was never set as the year 1.
        lastActivity: last > 0 ? new Date(last).toISOString() : null,
      };
    });
}

/**
 * Finished reviews of one session. A run without a clear verdict is left out. Only the latest run
 * counts: while a commit is being reviewed again, the older result must not be written for it.
 */
export async function aoReviews(sessionId: string): Promise<AoReview[]> {
  const states = listIn(await ao(["review", "ls", sessionId, "--json"]), "reviews");
  return states
    .flatMap((state) => {
      const run = state["latestRun"];
      if (!isFields(run)) return [];
      const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/\d+\/?$/.exec(text(run["prUrl"]) || text(state["prUrl"]))?.[1];
      const sha = text(run["targetSha"]);
      const result = { approved: "pass", changes_requested: "changes" }[text(run["verdict"])] as AoReview["result"] | undefined;
      if (!repo || !/^[0-9a-f]{40}$/.test(sha) || !result || run["status"] !== "completed") return [];
      return [{ repo, sha, result, note: text(run["body"]) }];
    });
}
