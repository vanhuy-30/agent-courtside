import { CourtsideError, EXIT } from "../adapters/errors.ts";
import { loadBoard, resolveRef } from "../adapters/service.ts";
import { tryCommand } from "../core/sheet.ts";
import type { Config, PrInfo } from "../core/types.ts";
import { parse } from "./args.ts";
import { plain, print, printJson, say } from "./say.ts";

const line = (label: string, text: string): void => print(plain(`  ${label}: ${text}`));

function show(info: PrInfo, task: { ref: string; title: string } | null): void {
  const { pack } = info;
  print(plain(`PR #${info.number} · ${info.title}`));
  print(`  ${info.url}`);
  if (task) print(plain(`  ${task.ref} · ${task.title}`));
  print(`  ${[say("pack.size", { files: pack.files, additions: pack.additions, deletions: pack.deletions }), say(`ci.${info.ci}`), say(`review.${info.review}`)].join(" · ")}`);
  print(`\n${say(pack.separateReview ? "pack.separate" : "pack.self")}`);
  for (const r of pack.risks) line(say(`pack.risk.${r.group}`), r.files.join(", "));
  if (pack.outOfScope?.length) line(say("pack.out_of_scope"), pack.outOfScope.join(", "));
  if (pack.unlisted > 0) print(`  ${say("pack.unlisted", { count: pack.unlisted })}`);
  line(say("pack.tests"), say(pack.tests.missing ? "pack.tests.missing" : pack.tests.changed > 0 ? "pack.tests.changed" : "pack.tests.none", { count: pack.tests.changed }));
  if (pack.tests.removed.length > 0) line(say("pack.tests.removed"), pack.tests.removed.join(", "));
  if (pack.commands.length > 0) print(`\n${say("pack.evidence")}`);
  for (const c of pack.commands) line(c.text, say(c.mentioned ? "pack.mentioned" : "pack.not_mentioned"));
  if (pack.doneWhen.length > 0) print(`\n${say("pack.done_when")}`);
  for (const d of pack.doneWhen) print(plain(`  [ ] ${d}`));
  print(`\n${say("pack.try")}\n  ${tryCommand(info)}`);
  print(`\n${say("pack.hint")}`);
}

/** `ref` names a task or a pull request: GitHub counts both together, so a number is never both. */
export async function pr(config: Config, args: string[]): Promise<number> {
  const { values, positionals } = parse(args, { json: { type: "boolean" } }, { names: ["ref"] });
  const { ref, project } = resolveRef(config, positionals[0] as string);
  const board = await loadBoard(config, [project]);
  const failed = board.errors[0];
  if (failed) throw new CourtsideError(failed.error.code, failed.error.params);
  const task = board.tasks.find((t) => t.pr && (t.number === ref.number || t.pr.number === ref.number)) ?? null;
  const info = task?.pr ?? board.pulls.find((p) => p.pr.number === ref.number)?.pr;
  if (!info) throw new CourtsideError("error.no_open_pr", { ref: `${ref.repo}#${ref.number}` }, EXIT.notEligible);
  if (values.json) printJson({ task: task?.ref ?? null, pr: info });
  else show(info, task);
  return EXIT.ok;
}
