import { readFileSync } from "node:fs";
import { EXIT, CourtsideError } from "../adapters/errors.ts";
import { heavyStatus } from "../adapters/heavy.ts";
import { checkTask, createTask, loadBoard, moveTask, projectById, reviewTask, type Board } from "../adapters/service.ts";
import { checkBody } from "../core/ready.ts";
import type { Config, Message, PrInfo, Task, TaskStatus } from "../core/types.ts";
import { choice, parse, required } from "./args.ts";
import { plain, print, printError, printJson, say, sayDuration, sayMessage } from "./say.ts";

const ORDER: readonly TaskStatus[] = ["blocked", "review", "doing", "ready", "backlog", "done"];
const list = (messages: readonly Message[]): void => messages.forEach((m) => print(`  - ${sayMessage(m)}`));
export const withText = (messages: readonly Message[]) => messages.map((m) => ({ code: m.code, params: m.params ?? {}, message: sayMessage(m) }));

/** Agents read this list, and `courtside pr` has the details. */
const withoutPack = ({ pack: _pack, ...pr }: PrInfo): Omit<PrInfo, "pack"> => pr;

export function printBoardErrors(board: Board): void {
  for (const e of board.errors) printError(`! ${say("cli.tasks.failed", { repo: e.repo, error: sayMessage(e.error) })}`);
}

function describe(task: Task): string {
  const pr = task.pr;
  const facts = [
    task.priority.toUpperCase(),
    task.size?.toUpperCase(),
    task.status === "done" ? null : sayDuration(Date.now() - Date.parse(task.since)),
    pr && `PR #${pr.number}`,
    pr && say(`ci.${pr.ci}`),
    pr && pr.review !== "none" && say(`review.${pr.review}`),
    pr && pr.fouls > 0 && say("cli.fouls", { count: pr.fouls }),
  ].filter(Boolean);
  return `${task.ref}  ${plain(task.title)}  (${facts.join(" · ")})`;
}

export async function tasks(config: Config, args: string[]): Promise<number> {
  const { values } = parse(args, { project: { type: "string" }, json: { type: "boolean" } }, { names: [] });
  const projects = values.project ? [projectById(config, values.project)] : config.projects;
  const board = await loadBoard(config, projects);
  if (values.json) {
    printJson({ tasks: board.tasks.map((t) => ({ ...t, pr: t.pr && withoutPack(t.pr), warnings: withText(t.warnings), readyProblems: withText(t.readyProblems) })), errors: board.errors.map((e) => ({ ...e, error: withText([e.error])[0] })) });
  } else {
    for (const status of ORDER) {
      const group = board.tasks.filter((t) => t.status === status);
      if (group.length === 0) continue;
      print(`${say(`status.${status}`)} (${group.length})`);
      for (const task of group) {
        print(`  ${describe(task)}`);
        if (task.blockedReason) print(`      ${plain(task.blockedReason)}`);
        for (const w of task.warnings) print(`      ! ${sayMessage(w)}`);
      }
    }
    if (board.tasks.length === 0 && board.errors.length === 0) print(say("cli.tasks.none"));
    printBoardErrors(board);
  }
  return board.errors.length > 0 ? EXIT.error : EXIT.ok;
}

function readText(path: string): string {
  try {
    return readFileSync(path === "-" ? 0 : path, "utf8");
  } catch {
    throw new CourtsideError("error.file", { path }, EXIT.usage);
  }
}

/** `config` is a function because checking a draft file needs no config. */
export async function task(config: () => Config, args: string[]): Promise<number> {
  const [action, ...rest] = args;
  switch (action) {
    case "check":
      return check(config, rest);
    case "create":
      return create(config(), rest);
    case "move":
      return move(config(), rest);
    case "review":
      return review(config(), rest);
    default:
      choice(action, ["check", "create", "move", "review"], "task");
      return EXIT.usage;
  }
}

async function check(config: () => Config, args: string[]): Promise<number> {
  const { values, positionals } = parse(args, { file: { type: "string" }, json: { type: "boolean" } }, { names: ["ref"], optional: 1 });
  const ref = positionals[0];
  if ((ref === undefined) === (values.file === undefined)) required(undefined, "<ref> | --file <md>");
  const result = ref === undefined ? { ref: values.file as string, title: null, problems: checkBody(readText(values.file as string)) } : await checkTask(config(), ref);
  const ok = result.problems.length === 0;
  if (values.json) printJson({ ...result, ok, problems: withText(result.problems) });
  else if (ok) print(say(ref === undefined ? "cli.check.file_ok" : "cli.check.ok", { ref: result.ref }));
  else {
    print(say("cli.check.failed", { ref: result.ref }));
    list(result.problems);
  }
  return ok ? EXIT.ok : EXIT.notEligible;
}

async function create(config: Config, args: string[]): Promise<number> {
  const { values } = parse(
    args,
    { project: { type: "string" }, title: { type: "string" }, file: { type: "string" }, size: { type: "string" }, priority: { type: "string" }, json: { type: "boolean" } },
    { names: [] },
  );
  const projectId = required(values.project, "--project");
  const title = required(values.title, "--title").trim();
  const size = choice(values.size, ["s", "m"] as const, "--size");
  const priority = choice(values.priority, ["p0", "p1", "p2"] as const, "--priority");
  const body = readText(required(values.file, "--file"));
  const problems = checkBody(body);
  const created = await createTask(config, { projectId, title, body, size, priority });
  if (values.json) printJson({ ...created, problems: withText(problems) });
  else {
    print(say("cli.create.done", created));
    if (problems.length > 0) {
      print(say("cli.create.incomplete"));
      list(problems);
    }
  }
  return EXIT.ok;
}

async function move(config: Config, args: string[]): Promise<number> {
  const { values, positionals } = parse(args, { reason: { type: "string" }, force: { type: "boolean" }, json: { type: "boolean" } }, { names: ["ref", "status"] });
  const to = choice(positionals[1], ["backlog", "ready", "doing", "blocked"] as const, "<status>");
  const moved = await moveTask(config, positionals[0] as string, to, { reason: values.reason, force: values.force ?? false });
  if (values.json) printJson({ ref: moved.ref, title: moved.title, status: to });
  else print(say("cli.move.done", { ref: moved.ref, status: say(`status.${to}`) }));
  return EXIT.ok;
}

async function review(config: Config, args: string[]): Promise<number> {
  const { values, positionals } = parse(args, { note: { type: "string" }, json: { type: "boolean" } }, { names: ["ref", "result"] });
  const result = choice(positionals[1], ["pass", "changes"] as const, "<result>");
  const recorded = await reviewTask(config, positionals[0] as string, result, required(values.note, "--note"));
  if (values.json) printJson({ ...recorded, result });
  else print(say("cli.review.done", { pr: recorded.pr, sha: recorded.sha.slice(0, 7), result: `review.${result}` }));
  return EXIT.ok;
}

export function locks(config: Config, args: string[]): number {
  const { values } = parse(args, { json: { type: "boolean" } }, { names: [] });
  const status = heavyStatus(config.limits.heavy_jobs);
  if (values.json) printJson(status);
  else {
    const line = (kind: "running" | "queue" | "memory", t: (typeof status.running)[number]): void =>
      print(`  ${say(`cli.locks.${kind}`, { time: sayDuration(Date.now() - Date.parse(kind === "queue" ? t.createdAt : t.stateSince)), command: plain(t.command.join(" ")), pid: t.pid, cwd: t.cwd })}`);
    print(say("cli.locks.capacity", { used: status.running.length, capacity: status.capacity }));
    for (const t of status.running) line("running", t);
    for (const t of status.waiting) line(t.reason, t);
  }
  return EXIT.ok;
}
