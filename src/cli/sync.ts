import { CourtsideError, EXIT } from "../adapters/errors.ts";
import { syncReviews } from "../adapters/sync.ts";
import type { Config } from "../core/types.ts";
import { parse } from "./args.ts";
import { print, printError, printJson, say, sayMessage } from "./say.ts";
import { withText } from "./tasks.ts";

export async function sync(config: Config, args: string[]): Promise<number> {
  const { values } = parse(args, { json: { type: "boolean" } }, { names: [] });
  if (!config.ao.enabled) throw new CourtsideError("error.ao_disabled");
  const { written, problems } = await syncReviews(config);
  if (values.json) printJson({ written, problems: withText(problems) });
  else {
    for (const w of written) print(say("cli.sync.written", { repo: w.repo, sha: w.sha.slice(0, 7), result: `review.${w.result}` }));
    if (written.length === 0) print(say("cli.sync.nothing"));
    for (const p of problems) printError(`! ${sayMessage(p)}`);
  }
  return problems.length > 0 ? EXIT.error : EXIT.ok;
}
