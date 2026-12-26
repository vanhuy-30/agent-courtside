import { EXIT, toMessage } from "../adapters/errors.ts";
import { readSource } from "../adapters/sources.ts";
import type { Config, Message, SourceTask } from "../core/types.ts";
import { parse } from "./args.ts";
import { plain, print, printError, printJson, say, sayMessage } from "./say.ts";
import { withText } from "./tasks.ts";

/** Runs every connector once, so that a person can try theirs. */
export async function sources(config: Config, args: string[]): Promise<number> {
  const { values } = parse(args, { json: { type: "boolean" } }, { names: [] });
  const found = await Promise.all(
    config.sources.map(async (source): Promise<{ id: string; name: string; tasks: SourceTask[]; skipped: number; problem: Message | null }> => {
      try {
        return { id: source.id, name: source.name, ...(await readSource(source, config)), problem: null };
      } catch (error) {
        return { id: source.id, name: source.name, tasks: [], skipped: 0, problem: toMessage(error) };
      }
    }),
  );
  if (values.json) printJson({ sources: found.map((s) => ({ ...s, problem: s.problem && withText([s.problem])[0] })) });
  else {
    if (found.length === 0) print(say("cli.sources.none"));
    for (const s of found) {
      if (s.problem) {
        printError(plain(sayMessage(s.problem)));
        continue;
      }
      print(plain(`${s.name} (${s.tasks.length})`));
      for (const t of s.tasks) print(`  ${plain([config.projects.find((p) => p.id === t.projectId)?.code ?? say("ui.sources.no_project"), t.id, t.title, t.status].filter(Boolean).join(" · "))}`);
      if (s.skipped > 0) print(`  ${say("ui.sources.skipped", { count: s.skipped })}`);
    }
  }
  return found.some((s) => s.problem) ? EXIT.error : EXIT.ok;
}
