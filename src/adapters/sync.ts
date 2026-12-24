import type { AgentSession } from "../core/agents.ts";
import type { Config, Message } from "../core/types.ts";
import { aoReviews, aoSessions } from "./ao.ts";
import { toMessage } from "./errors.ts";
import { hasReviewStatus, inConfig, setReviewStatus } from "./github.ts";

export interface SyncResult {
  written: { repo: string; sha: string; result: "pass" | "changes" }[];
  problems: Message[];
}

/**
 * Copies finished AO reviews to GitHub as `courtside/review`, on the very commit that was reviewed.
 * A commit that already has a result is never touched, so running it again changes nothing.
 * `settled` remembers such commits between calls to save requests.
 */
export async function syncReviews(config: Config, sessions?: readonly AgentSession[], settled = new Set<string>()): Promise<SyncResult> {
  const result: SyncResult = { written: [], problems: [] };
  const withPr = (sessions ?? (await aoSessions())).filter((s) => s.prUrls.length > 0);
  // Reading in parallel keeps a slow AO from adding up. Writing stays one at a time.
  for (const read of await Promise.allSettled(withPr.map((s) => aoReviews(s.id)))) {
    try {
      if (read.status === "rejected") throw read.reason;
      for (const review of read.value) {
        const key = `${review.repo.toLowerCase()}@${review.sha}`;
        if (settled.has(key) || !inConfig(review.repo, config.projects)) continue;
        if (!(await hasReviewStatus(review.repo, review.sha))) {
          await setReviewStatus(review.repo, review.sha, review.result, review.note || "Reviewed in agent-orchestrator");
          result.written.push({ repo: review.repo, sha: review.sha, result: review.result });
        }
        settled.add(key);
      }
    } catch (error) {
      result.problems.push(toMessage(error));
    }
  }
  return result;
}
