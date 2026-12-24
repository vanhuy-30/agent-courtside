import { constants } from "node:os";
import { EXIT } from "../adapters/errors.ts";
import { runHeavy } from "../adapters/heavy.ts";
import type { Config } from "../core/types.ts";
import { parse, usage, wholeNumber } from "./args.ts";
import { printError, say, sayMessage } from "./say.ts";

const DEFAULT_WAIT_SECONDS = 300;

export async function run(config: Config, args: string[]): Promise<number> {
  const split = args.indexOf("--");
  if (split === -1 || split === args.length - 1) throw usage("courtside run [--wait <s>] [--ignore-memory] -- <command>");
  const command = args.slice(split + 1);
  const { values } = parse(args.slice(0, split), { wait: { type: "string" }, "ignore-memory": { type: "boolean" } }, { names: [] });
  const result = await runHeavy({
    command,
    limits: config.limits,
    waitSeconds: values.wait === undefined ? DEFAULT_WAIT_SECONDS : wholeNumber(values.wait, "--wait", 86_400),
    ignoreMemory: values["ignore-memory"] ?? false,
    // stdout belongs to the command, so Courtside only speaks on stderr.
    notify: (message) => printError(`courtside: ${sayMessage(message)}`),
  });
  switch (result.kind) {
    case "exited":
      return result.code;
    case "busy":
      printError(`courtside: ${sayMessage(result.reason)}`);
      return EXIT.busy;
    case "not_found":
      printError(`courtside: ${say("run.not_found", { command: command[0] as string })}`);
      return 127;
    case "signalled": {
      // Die the same way, so the caller sees the signal and not just a number.
      process.kill(process.pid, result.signal);
      await new Promise((resolve) => setTimeout(resolve, 200));
      return 128 + (constants.signals[result.signal] ?? 0);
    }
  }
}
