import type { Task } from "./types.ts";

/** Text to paste into an agent. The agent sees nothing else, so it holds the whole issue. */
export const assignmentSheet = (task: Pick<Task, "ref" | "title" | "url" | "body">): string => `${task.ref}: ${task.title}
${task.url}

Follow \`.courtside/rules/worker.md\`.
Before you start, run: ~/.courtside/bin/courtside task move ${task.ref} doing

---

${task.body.trim()}
`;
