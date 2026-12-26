import { CourtsideError, EXIT } from "../adapters/errors.ts";
import { loadConfig, readConfigText } from "../adapters/home.ts";
import type { Config } from "../core/types.ts";
import { parse, usage } from "./args.ts";
import { doctor } from "./doctor.ts";
import { hook } from "./hook.ts";
import { init } from "./init.ts";
import { run } from "./run.ts";
import { next } from "./next.ts";
import { pr } from "./pr.ts";
import { print, printError, printJson, say, sayMessage, setLanguage } from "./say.ts";
import { sessions } from "./sessions.ts";
import { setup } from "./setup.ts";
import { sources } from "./sources.ts";
import { standup } from "./standup.ts";
import { sync } from "./sync.ts";
import { locks, task, tasks } from "./tasks.ts";
import { ui } from "./ui.ts";

declare const COURTSIDE_VERSION: string;

const COMMANDS: readonly (readonly [string, string])[] = [
  ["setup", "setup"],
  ["doctor", "doctor [--json]"],
  ["init", "init <project-id> [--yes]"],
  ["tasks", "tasks [--project <id>] [--json]"],
  ["sessions", "sessions [--json]"],
  ["sources", "sources [--json]"],
  ["check", "task check <ref> | --file <md> [--json]"],
  ["create", "task create --project <id> --title <t> --file <md> --size s|m --priority p0|p1|p2"],
  ["move", "task move <ref> backlog|ready|doing|blocked [--reason <text>] [--force]"],
  ["review", "task review <ref> pass|changes --note <text>"],
  ["pr", "pr <ref> [--json]"],
  ["run", "run [--wait <s>] [--ignore-memory] -- <command>"],
  ["locks", "locks [--json]"],
  ["standup", "standup [--since 24h] [--json]"],
  ["next", "next [--json]"],
  ["sync", "sync [--json]"],
  ["ui", "ui [--port 4455] [--no-open]"],
];

function help(): void {
  print(say("cli.help", { version: COURTSIDE_VERSION }));
  for (const [key, syntax] of COMMANDS) print(`  ${syntax}\n      ${say(`cli.help.${key}`)}`);
}

/** Uses the config's language even when another field is wrong, or the system's without a config. */
function chooseLanguage(): void {
  const text = readConfigText();
  const configured = text === null ? undefined : /^\s*"?language"?:\s*["']?(vi|en)\b/m.exec(text)?.[1];
  const system = process.env["LC_ALL"] || process.env["LC_MESSAGES"] || process.env["LANG"] || "";
  setLanguage((configured ?? (system.startsWith("vi") ? "vi" : "en")) as Config["language"]);
}

async function dispatch(args: string[]): Promise<number> {
  const [command, ...rest] = args;
  switch (command) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      help();
      return command === undefined ? EXIT.usage : EXIT.ok;
    case "--version":
    case "version":
      print(COURTSIDE_VERSION);
      return EXIT.ok;
    case "setup":
      parse(rest, {}, { names: [] });
      return setup();
    case "doctor":
      return doctor(parse(rest, { json: { type: "boolean" } }, { names: [] }).values.json ?? false);
    case "init": {
      const { values, positionals } = parse(rest, { yes: { type: "boolean" } }, { names: ["project-id"] });
      return init(loadConfig(), positionals[0] as string, values.yes ?? false);
    }
    case "tasks":
      return tasks(loadConfig(), rest);
    case "sessions":
      return sessions(loadConfig(), rest);
    case "sources":
      return sources(loadConfig(), rest);
    case "pr":
      return pr(loadConfig(), rest);
    case "hook":
      return hook(rest);
    case "task":
      return task(loadConfig, rest);
    case "run":
      return run(loadConfig(), rest);
    case "locks":
      return locks(loadConfig(), rest);
    case "standup":
      return standup(loadConfig(), rest);
    case "next":
      return next(loadConfig(), rest);
    case "sync":
      return sync(loadConfig(), rest);
    case "ui":
      return ui(rest);
    default:
      throw usage(command);
  }
}

function report(error: unknown, json: boolean): number {
  if (!(error instanceof CourtsideError)) {
    printError(say("error.unexpected", { detail: error instanceof Error ? (process.env["DEBUG"] ? (error.stack ?? error.message) : error.message) : String(error) }));
    return EXIT.error;
  }
  const reasons = error.reasons.map((r) => ({ code: r.code, params: r.params ?? {}, message: sayMessage(r) }));
  if (json) printJson({ error: { code: error.detail.code, params: error.detail.params ?? {}, message: sayMessage(error.detail), reasons } });
  else {
    printError(sayMessage(error.detail));
    for (const r of reasons) printError(`  - ${r.message}`);
  }
  return error.exitCode;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  // Everything after "--" belongs to the wrapped command.
  const own = args.includes("--") ? args.slice(0, args.indexOf("--")) : args;
  try {
    chooseLanguage();
    if (process.platform === "win32") throw new CourtsideError("error.windows");
    process.exitCode = await dispatch(args);
  } catch (error) {
    process.exitCode = report(error, own.includes("--json"));
  }
}

// `courtside tasks | head` closes the pipe early; that is not an error.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});

await main();
