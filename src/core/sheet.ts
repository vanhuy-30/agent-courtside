import { missingSections, type SectionName } from "./ready.ts";
import type { PrInfo, Task } from "./types.ts";

/** What an agent should assume when a small task does not say it. */
export const PROPOSALS: Partial<Record<SectionName, string>> = {
  "Files in scope": "the fewest files that reach the goal. Name them in the pull request.",
  "Done when": "the goal can be seen to work, and everything that worked before still does.",
  "Verify with": "the project's own checks, as its package.json, Makefile or CI files name them.",
};

function openPoints(body: string): string {
  const lines = missingSections(body).flatMap((s) => (PROPOSALS[s] ? [`- ${s}: ${PROPOSALS[s]}`] : []));
  return lines.length > 0 ? `\nThe task leaves some things open. Assume this:\n${lines.join("\n")}\n` : "";
}

/** Text to paste into an agent. The agent sees nothing else, so it holds the whole issue. */
export const assignmentSheet = (task: Pick<Task, "ref" | "title" | "url" | "body">): string => `${task.ref}: ${task.title}
${task.url}

Follow \`.courtside/rules/worker.md\`.
Before you start, run: ~/.courtside/bin/courtside task move ${task.ref} doing
${openPoints(task.body)}
---

${task.body.trim()}
`;

/**
 * Text for a session that reviews without having written the code. It leaves out the description of
 * the pull request: those are the words of the side under review.
 */
export function reviewSheet(pr: PrInfo, task: Pick<Task, "ref" | "title" | "body"> | null): string {
  const { risks, outOfScope, tests, unlisted } = pr.pack;
  const first = [
    ...risks.map((r) => `- ${r.group}: ${r.files.join(", ")}`),
    ...(outOfScope?.length ? [`- outside "Files in scope": ${outOfScope.join(", ")}`] : []),
    ...(tests.removed.length ? [`- tests removed: ${tests.removed.join(", ")}`] : []),
    ...(tests.missing ? ["- code changed, but no test did"] : []),
    ...(unlisted > 0 ? [`- ${unlisted} more files that are not listed here`] : []),
  ];
  return `Review pull request ${pr.repo}#${pr.number}
${pr.url}

Follow \`.courtside/rules/reviewer.md\` if the repository has it. Do not edit code and do not merge.
Read the change with: gh pr diff ${pr.number} --repo ${pr.repo}
${first.length ? `\nLook here first:\n${first.join("\n")}\n` : ""}${
    task
      ? `
Record the result with one of:
~/.courtside/bin/courtside task review ${task.ref} pass --note "<summary>"
~/.courtside/bin/courtside task review ${task.ref} changes --note "<summary>"

---

# Task ${task.ref}

${task.body.trim()}
`
      : "\nNo task describes this change. Report what you find to the person who asked.\n"
  }`;
}

/** Checks the change out beside the project, so no running agent loses its files. Runs in the project folder. */
export const tryCommand = (pr: Pick<PrInfo, "number" | "repo">): string => {
  const folder = `../${pr.repo.split("/")[1] ?? "repo"}-pr-${pr.number}`;
  return `git fetch origin pull/${pr.number}/head && git worktree add --detach ${folder} FETCH_HEAD`;
};
