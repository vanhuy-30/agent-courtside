import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { CourtsideError } from "../adapters/errors.ts";
import { createLabel, missingLabels } from "../adapters/github.ts";
import { ensureDir, expandHome, isDirectory } from "../adapters/home.ts";
import { projectById } from "../adapters/service.ts";
import type { Config } from "../core/types.ts";
import coordinator from "../../plugin/rules/coordinator.md";
import reviewer from "../../plugin/rules/reviewer.md";
import worker from "../../plugin/rules/worker.md";
import taskTemplate from "../../plugin/templates/task.md";
import { usage } from "./args.ts";
import { print, say } from "./say.ts";

const issueTemplate = `---
name: Courtside task
about: One piece of work for one pull request
labels: cs:backlog
---
${taskTemplate}`;

const FILES: readonly (readonly [string, string])[] = [
  [".github/ISSUE_TEMPLATE/courtside-task.md", issueTemplate],
  [".courtside/rules/coordinator.md", coordinator],
  [".courtside/rules/worker.md", worker],
  [".courtside/rules/reviewer.md", reviewer],
];

async function confirmed(): Promise<boolean> {
  if (!process.stdin.isTTY) throw usage(say("cli.init.need_yes"));
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^(y|yes|c|có)$/i.test((await terminal.question(say("cli.init.confirm"))).trim());
  } finally {
    terminal.close();
  }
}

export async function init(config: Config, projectId: string, yes: boolean): Promise<number> {
  const project = projectById(config, projectId);
  const root = expandHome(project.path);
  if (!isDirectory(root)) throw new CourtsideError("cli.doctor.path_missing", { id: project.id, path: root });

  const labels = await missingLabels(project.repo);
  const files = FILES.map(([path, text]) => ({ path, text, exists: existsSync(join(root, path)) }));
  const toWrite = files.filter((f) => !f.exists);

  print(say("cli.init.plan", { repo: project.repo }));
  for (const l of labels) print(`  + ${say("cli.init.label", { name: l.name })}`);
  for (const f of files) print(f.exists ? `  = ${say("cli.init.kept", { path: f.path })}` : `  + ${say("cli.init.file", { path: join(root, f.path) })}`);

  if (labels.length + toWrite.length === 0) print(say("cli.init.nothing"));
  else {
    if (!yes && !(await confirmed())) {
      print(say("cli.init.cancelled"));
      return 0;
    }
    for (const l of labels) await createLabel(project.repo, l);
    for (const f of toWrite) {
      ensureDir(dirname(join(root, f.path)));
      writeFileSync(join(root, f.path), f.text, { flag: "wx" });
    }
    print(say("cli.init.done"));
  }

  print();
  print(say("cli.init.ao"));
  print(`  ao project set-config <ao-project-id> \\
    --orchestrator-rules-file .courtside/rules/coordinator.md \\
    --agent-rules-file .courtside/rules/worker.md \\
    --reviewer-rules-file .courtside/rules/reviewer.md`);
  return 0;
}
