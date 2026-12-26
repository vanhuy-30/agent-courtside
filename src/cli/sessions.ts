import { EXIT, toMessage } from "../adapters/errors.ts";
import { loadBoard } from "../adapters/service.ts";
import { listSessions, Places, readStops } from "../adapters/sessions.ts";
import { clashesOf, follow, NOTHING_SEEN, sessionInfos, type Clash, type SessionInfo, type SessionStatus } from "../core/sessions.ts";
import type { Config, Message, Task } from "../core/types.ts";
import { parse } from "./args.ts";
import { plain, print, printError, printJson, say, sayDuration, sayMessage } from "./say.ts";
import { withText } from "./tasks.ts";

interface Overview {
  sessions: SessionInfo[];
  clashes: Clash[];
  problem: Message | null;
}

/** One look, without a memory: a session that vanished is only noticed while the board is open. */
export async function lookAtSessions(config: Config, tasks: (projectIds: Set<string>) => Promise<readonly Task[]>): Promise<Overview> {
  if (!config.sessions.enabled) return { sessions: [], clashes: [], problem: null };
  try {
    const { sessions, claude } = await listSessions(config);
    const places = await new Places().of(sessions, config);
    const used = new Set(Object.values(places).flatMap((p) => p.projectId ?? []));
    const now = Date.now();
    return {
      sessions: sessionInfos({ track: follow(NOTHING_SEEN, sessions, now), places, tasks: await tasks(used), stops: readStops(sessions), claude, now }),
      clashes: clashesOf(sessions, places),
      problem: null,
    };
  } catch (error) {
    return { sessions: [], clashes: [], problem: toMessage(error) };
  }
}

const ORDER: readonly SessionStatus[] = ["waiting", "stopped", "failed", "lost", "busy", "idle"];

export async function sessions(config: Config, args: string[]): Promise<number> {
  const { values } = parse(args, { json: { type: "boolean" } }, { names: [] });
  // Tasks only add a name to a session, so a repo that cannot be read is no reason to fail.
  const found = await lookAtSessions(config, async (ids) => (await loadBoard(config, config.projects.filter((p) => ids.has(p.id)))).tasks);
  if (values.json) {
    printJson({ ...found, problem: found.problem && withText([found.problem])[0] });
    return found.problem ? EXIT.error : EXIT.ok;
  }
  if (found.problem) {
    printError(sayMessage(found.problem));
    return EXIT.error;
  }
  const where = (id: string | null, folder: string): string => config.projects.find((p) => p.id === id)?.code ?? folder;
  for (const status of ORDER) {
    const group = found.sessions.filter((s) => s.status === status);
    if (group.length === 0) continue;
    print(`${say(`session.status.${status}`)} (${group.length})`);
    for (const s of group) {
      const why = s.waitingFor ?? s.problem;
      const facts = [where(s.projectId, s.folder), s.name ?? say("session.unnamed"), why && say(`session.why.${why}`), s.taskRef, s.branch, s.startedAt && say("session.opened", { time: sayDuration(Date.now() - Date.parse(s.startedAt)) })];
      print(`  ${plain(facts.filter(Boolean).join(" · "))}`);
      if (s.command) print(`      ${plain(s.command)}`);
    }
  }
  for (const c of found.clashes) print(`! ${where(c.projectId, "")}: ${plain(say(`clash.${c.kind}`, { count: c.kind === "folder" ? c.sessions.length : c.files.length, files: c.files.slice(0, 3).join(", ") }))}`);
  if (found.sessions.length === 0) print(say(config.sessions.enabled ? "session.none" : "session.off"));
  return EXIT.ok;
}
