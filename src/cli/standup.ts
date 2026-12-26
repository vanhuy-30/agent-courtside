import { aoSessions } from "../adapters/ao.ts";
import { EXIT } from "../adapters/errors.ts";
import { heavyStatus, memoryStarved } from "../adapters/heavy.ts";
import { loadBoard } from "../adapters/service.ts";
import { agentsOf } from "../core/agents.ts";
import { closedSince, needsOf, projectSummaries, standupOf, type Standup } from "../core/summary.ts";
import type { Config } from "../core/types.ts";
import { parse, timeSpan } from "./args.ts";
import { plain, print, printJson, say, sayDuration, sayMessage } from "./say.ts";
import { lookAtSessions } from "./sessions.ts";
import { printBoardErrors, withText } from "./tasks.ts";

const elapsed = (from: string): string => sayDuration(Date.now() - Date.parse(from));

function section(title: string, lines: string[]): void {
  print(`${title}: ${lines.length === 0 ? say("cli.standup.none") : ""}`.trimEnd());
  for (const line of lines) print(`  ${plain(line)}`);
}

function show(standup: Standup): void {
  section(say("cli.standup.needs"), standup.needs.map((n) => [say(`need.kind.${n.kind}`), n.ref, sayMessage(n.detail)].filter(Boolean).join(" · ")));
  section(say("cli.standup.running"), standup.running.map((t) => `${t.ref} · ${t.title} · ${say(`status.${t.status}`)} ${elapsed(t.since)}`));
  section(say("cli.standup.done", { since: new Date(standup.since).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) }), standup.done.map((t) => `${t.ref} · ${t.title}`));
  section(say("cli.standup.idle"), standup.idleProjects.map((p) => `${p.name} · ${p.lastActivity ? say("cli.standup.last_activity", { time: elapsed(p.lastActivity) }) : say("cli.standup.no_activity")}`));
}

export async function standup(config: Config, args: string[]): Promise<number> {
  const { values } = parse(args, { since: { type: "string" }, json: { type: "boolean" } }, { names: [] });
  const now = new Date();
  const from = new Date(now.getTime() - timeSpan(values.since ?? "24h", "--since"));
  const board = await loadBoard(config, config.projects, new Date(Math.min(from.getTime(), closedSince(now).getTime())));
  // Without AO the standup is complete except for agents that wait for an answer.
  const agentInput = config.ao.enabled ? agentsOf(await aoSessions().catch(() => []), board.tasks).needInput : [];
  const { sessions } = await lookAtSessions(config, () => Promise.resolve(board.tasks));
  const memoryWaiting = memoryStarved(heavyStatus(config.limits.heavy_jobs));
  const needs = needsOf(board.tasks, config.limits, now, { memoryWaiting, agentInput, sessions });
  // A project that could not be read is unknown, not idle.
  const readable = config.projects.filter((p) => !board.errors.some((e) => e.projectId === p.id));
  const result = standupOf(board.tasks, needs, projectSummaries(board.tasks, readable, now), from);
  if (values.json) {
    printJson({ ...result, needs: result.needs.map((n) => ({ ...n, detail: withText([n.detail])[0] })), errors: board.errors.map((e) => ({ ...e, error: withText([e.error])[0] })) });
  } else {
    show(result);
    printBoardErrors(board);
  }
  return board.errors.length > 0 ? EXIT.error : EXIT.ok;
}
