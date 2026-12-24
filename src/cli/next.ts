import { EXIT } from "../adapters/errors.ts";
import { loadBoard, loadDependencies } from "../adapters/service.ts";
import { planNext } from "../core/next.ts";
import type { Config } from "../core/types.ts";
import { parse } from "./args.ts";
import { plain, print, printJson, say, sayMessage } from "./say.ts";
import { printBoardErrors, withText } from "./tasks.ts";

export async function next(config: Config, args: string[]): Promise<number> {
  const { values } = parse(args, { json: { type: "boolean" } }, { names: [] });
  const board = await loadBoard(config);
  const plan = planNext({ tasks: board.tasks, config, dependencies: await loadDependencies(board.tasks) });
  if (values.json) {
    printJson({
      handleFirst: plan.handleFirst.map((h) => ({ ref: h.ref, reason: withText([h.reason])[0] })),
      run: plan.run,
      hold: plan.hold && withText([plan.hold])[0],
      skipped: plan.skipped.map((s) => ({ ...s, reasons: withText(s.reasons) })),
      errors: board.errors.map((e) => ({ ...e, error: withText([e.error])[0] })),
    });
  } else {
    if (plan.handleFirst.length > 0) {
      print(say("cli.next.first"));
      for (const h of plan.handleFirst) print(`  - ${plain([h.ref, sayMessage(h.reason)].filter(Boolean).join(" · "))}`);
    }
    print(say("cli.next.run"));
    if (plan.run.length === 0) print(`  ${plan.hold ? sayMessage(plan.hold) : say("cli.next.none")}`);
    plan.run.forEach((r, i) => print(`  ${i + 1}. ${r.ref} · ${plain(r.title)}`));
    if (plan.skipped.length > 0) {
      print(say("cli.next.skipped"));
      for (const s of plan.skipped) print(`  - ${s.ref} · ${plain(s.title)}: ${s.reasons.map(sayMessage).join("; ")}`);
    }
    printBoardErrors(board);
  }
  return board.errors.length > 0 ? EXIT.error : EXIT.ok;
}
