/** The street around the court: who is where, and what is new. It draws nothing and only repeats what is known. */
import type { BoardState } from "./api.ts";
import type { SessionInfo } from "./sessions.ts";
import type { Message, PrInfo, PullInfo, Task, Zone } from "./types.ts";

/** At a desk, waving at the kerb, asleep at the desk, on the court with the ball, or done for now. */
export type Spot = "desk" | "kerb" | "nap" | "court" | "rest";

/** A task, a pull request or a session. A task and its session are one person. */
export interface Person {
  /** Ref of the task or pull request, else the key of the session. */
  id: string;
  projectId: string | null;
  place: Spot;
  /** A session works right now. Without one, only GitHub says that somebody does. */
  live: boolean;
  /** The work is closed, and this person rests from it. */
  merged: boolean;
  /** On the shirt. */
  number: number | null;
  /** Empty when a session has no name. */
  title: string;
  /** The few words above the head. */
  label: Message | null;
  /** 0 coding, 1 being checked, 2 waiting for a review, 3 waiting for the merge. Null when nobody knows. */
  step: 0 | 1 | 2 | 3 | null;
  task: string | null;
  pull: string | null;
  session: string | null;
}

export interface House {
  /** Null for the house of all folders outside the config. */
  id: string | null;
  name: string;
  /** Place in the config: it decides colour and animal, whatever happens. -1 outside the config. */
  look: number;
  /** Keys of tasks that wait for somebody. */
  parcels: string[];
  /** A heavy job runs here. */
  heavy: boolean;
  /** Sessions work in the same folder or on the same files. */
  clash: boolean;
}

export interface Street {
  houses: House[];
  people: Person[];
  /** People who found no place in the picture. The lists have them all. */
  hidden: number;
}

const HOUSES = 6;
const PARCELS = 3;
const REST_MS = 12 * 3_600_000;
/** How many fit: at the desks and at the kerb of one house, on the court, and in the resting corner. */
const ROOM = { desk: 2, kerb: 2, court: 4, rest: 6 };

const STEPS: Record<Zone, 0 | 1 | 2 | 3> = { perimeter: 0, mid: 1, paint: 2, rim: 3 };
const label = (name: string, params?: Message["params"]): Message => ({ code: `street.${name}`, ...(params ? { params } : {}) });
const asks = (s: SessionInfo): Message => label(s.waitingFor === "permission" || s.waitingFor === "input" ? s.waitingFor : "waiting");

type Position = Pick<Person, "place" | "live" | "label">;
const position = (place: Spot, words: Message | null = null, live = false): Position => ({ place, live, label: words });

/** What a session says is newer than what GitHub says, so it comes first. */
function urgent(s: SessionInfo | undefined): Position | null {
  if (s?.status === "waiting") return position("kerb", asks(s));
  if (s?.status === "stopped" || s?.status === "failed") return position("kerb", label("stopped"));
  return s?.status === "lost" ? position("nap", label("lost")) : null;
}

const needsWork = (pr: PrInfo | null): Message | null => (pr && (pr.ci === "fail" || pr.review === "changes") ? label("failing") : null);

function positionOf(task: Task, s: SessionInfo | undefined, asking: boolean): Position {
  const first = urgent(s);
  if (first) return first;
  if (task.status === "blocked" || asking) return position("kerb", label("input"));
  if (s?.status === "busy") return position("desk", null, true);
  if (task.pr?.fouledOut) return position("kerb", label("fouls", { count: task.pr.fouls }));
  if (task.zone === "rim" || task.zone === "paint") return position("court", label(task.zone === "rim" ? "merge" : "review"));
  if (task.zone === "mid") return position("desk", needsWork(task.pr));
  return position(s ? "rest" : "desk");
}

function pullPosition(pr: PrInfo): Position & { step: Person["step"] } {
  if (pr.isDraft) return { ...position("desk"), step: 0 };
  if (pr.ci === "fail" || pr.ci === "pending" || pr.review === "changes") return { ...position("desk", needsWork(pr)), step: 1 };
  return pr.review === "pass" ? { ...position("court", label("merge")), step: 3 } : { ...position("court", label("review")), step: 2 };
}
const pullRef = ({ pr }: PullInfo): string => `${pr.repo}#${pr.number}`;

/** Everyone, also those who do not fit into the picture. The most urgent session comes first. */
export function peopleOf(state: BoardState): Person[] {
  const asking = new Set(state.needs.filter((n) => n.kind === "agent_input").map((n) => n.ref));
  const moving = state.tasks.filter((t) => t.status === "doing" || t.status === "review" || t.status === "blocked");
  const taken = new Set<string>();
  const tasks = moving.map((task): Person => {
    const session = state.sessions.find((s) => s.taskRef === task.ref);
    if (session) taken.add(session.key);
    return { id: task.ref, projectId: task.projectId, ...positionOf(task, session, asking.has(task.ref)), merged: false, number: task.number, title: task.title, step: task.zone ? STEPS[task.zone] : null, task: task.ref, pull: null, session: session?.key ?? null };
  });
  const sessions = state.sessions.filter((s) => !taken.has(s.key)).map((s): Person => {
    const task = state.tasks.find((t) => t.ref === s.taskRef);
    return { id: s.key, projectId: s.projectId, ...(urgent(s) ?? (s.status === "busy" ? position("desk", null, true) : position("rest"))), merged: false, number: task?.number ?? null, title: s.name ?? "", step: null, task: s.taskRef, pull: null, session: s.key };
  });
  const pulls = state.pulls.map((p): Person => ({ id: pullRef(p), projectId: p.projectId, ...pullPosition(p.pr), merged: false, number: p.pr.number, title: p.pr.title, task: null, pull: pullRef(p), session: null }));
  const from = Date.parse(state.updatedAt ?? "") - REST_MS;
  const done = state.tasks
    .filter((t) => t.status === "done" && Date.parse(t.since) >= from)
    .sort((a, b) => Date.parse(b.since) - Date.parse(a.since))
    .map((t): Person => ({ id: t.ref, projectId: t.projectId, ...position("rest"), merged: true, number: t.number, title: t.title, step: null, task: t.ref, pull: null, session: null }));
  return [...tasks, ...sessions, ...pulls, ...done];
}

const waitingTasks = (state: BoardState): { key: string; projectId: string | null }[] => [
  ...state.bench.flatMap((ref) => state.tasks.filter((t) => t.ref === ref).map((t) => ({ key: ref, projectId: t.projectId }))),
  ...state.sources.flatMap((s) => s.tasks.map((t) => ({ key: `${s.id} ${t.id}`, projectId: t.projectId }))),
];

export function streetOf(state: BoardState): Street {
  const everyone = peopleOf(state);
  const atHome = everyone.filter((p) => p.place !== "rest");
  const outside = everyone.some((p) => p.projectId === null);
  const known = state.projects.map((p, look) => ({ p, look, lively: atHome.some((x) => x.projectId === p.id) }));
  const chosen = known
    .filter((x) => x.p.active || x.lively)
    .sort((a, b) => Number(b.lively) - Number(a.lively) || a.look - b.look)
    .slice(0, HOUSES - (outside ? 1 : 0))
    .sort((a, b) => a.look - b.look);
  const waiting = waitingTasks(state);
  const houses: House[] = chosen.map(({ p, look }) => ({
    id: p.id,
    name: p.name,
    look,
    parcels: waiting.filter((t) => t.projectId === p.id).slice(0, PARCELS).map((t) => t.key),
    heavy: state.heavy.running.some((job) => job.where === p.code),
    clash: state.clashes.some((c) => c.projectId === p.id),
  }));
  if (outside) houses.push({ id: null, name: "", look: -1, parcels: [], heavy: false, clash: false });

  const used = new Map<string, number>();
  // Who just merged always finds a place to rest, because that is what the street celebrates.
  const newest = everyone.find((p) => p.merged);
  const rank = (p: Person): number => (p === newest ? 0 : p.step === 3 ? 1 : 2);
  const order = [...everyone].sort((a, b) => rank(a) - rank(b));
  const fits = new Set(
    order.filter((p) => {
      if (!houses.some((h) => h.id === p.projectId)) return false;
      const spot = p.place === "nap" ? "desk" : p.place;
      const key = spot === "court" || spot === "rest" ? spot : `${spot} ${p.projectId}`;
      const count = (used.get(key) ?? 0) + 1;
      if (count > ROOM[spot]) return false;
      used.set(key, count);
      return true;
    }),
  );
  return { houses, people: order.filter((p) => fits.has(p)), hidden: everyone.length - fits.size };
}

/** A person is the same with a new id when the session stays, such as after it got a task. */
export const samePerson = (a: Person, b: Person): boolean => a.id === b.id || (a.session !== null && a.session === b.session);

/** What to tell since the last look, the most important first. */
export function newsOf(before: BoardState, after: BoardState): Message[] {
  if (before.updatedAt === null) return [];
  const old = peopleOf(before);
  const code = (id: string | null): string => after.projects.find((p) => p.id === id)?.code ?? "";
  const tell = (p: Person, what: string): Message => {
    const folder = after.sessions.find((s) => s.key === p.session)?.folder ?? "";
    return { code: `news.${what}`, params: { name: [code(p.projectId) || folder, p.number !== null && `#${p.number}`].filter(Boolean).join(" "), title: p.title || folder } };
  };
  const people = peopleOf(after).flatMap((p): Message[] => {
    const was = old.find((o) => samePerson(o, p));
    if (p.merged) {
      if (was?.merged) return [];
      const task = before.tasks.find((t) => t.ref === p.id);
      return task && task.status !== "done" ? [tell(p, task.pr ? "merged" : "done")] : [];
    }
    if (!was) return p.place === "desk" || p.place === "court" ? [tell(p, p.place === "court" ? "ready" : "started")] : p.place === "rest" ? [] : [tell(p, p.place === "nap" ? "lost" : "waiting")];
    if (was.place === p.place) return [];
    if (p.place === "desk") return was.place === "kerb" || was.place === "nap" ? [tell(p, "back")] : [];
    return [tell(p, { kerb: "waiting", nap: "lost", court: "ready", rest: "resting" }[p.place])];
  });
  const knownTasks = new Set([...before.tasks.map((t) => t.ref), ...waitingTasks(before).map((t) => t.key)]);
  const title = (key: string): string => after.tasks.find((t) => t.ref === key)?.title ?? after.sources.flatMap((s) => s.tasks.map((t) => ({ key: `${s.id} ${t.id}`, title: t.title }))).find((t) => t.key === key)?.title ?? "";
  const arrived = waitingTasks(after).filter((t) => !knownTasks.has(t.key)).map((t): Message => ({ code: "news.arrived", params: { name: code(t.projectId), title: title(t.key) } }));
  const rank = ["news.merged", "news.waiting", "news.lost", "news.ready"];
  const place = (m: Message): number => (rank.indexOf(m.code) + rank.length + 1) % (rank.length + 1);
  return [...people, ...arrived].sort((a, b) => place(a) - place(b));
}
