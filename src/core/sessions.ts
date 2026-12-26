/** Claude Code sessions on this machine: what they are doing and who they belong to. Never what they say. */
import type { Task } from "./types.ts";

export type LiveStatus = "waiting" | "busy" | "idle" | "failed";
export type SessionStatus = LiveStatus | "stopped" | "lost";
export type WaitingFor = "permission" | "input" | "sandbox" | "worker" | "dialog" | "other";

export interface RawSession {
  key: string;
  /** For `claude --resume`. */
  sessionId: string | null;
  /** For `claude attach`. Only background sessions have one. */
  attachId: string | null;
  name: string | null;
  cwd: string;
  status: LiveStatus;
  waitingFor: WaitingFor | null;
  startedAt: string | null;
}

/** Where a session works, as git tells it. */
export interface Place {
  projectId: string | null;
  /** Top folder of the working tree. */
  folder: string;
  branch: string | null;
  /** Files that differ from the main branch, or null when nobody asked. */
  changed: string[] | null;
}

export interface SessionInfo {
  key: string;
  name: string | null;
  projectId: string | null;
  /** Last part of the folder, for sessions outside the config. */
  folder: string;
  status: SessionStatus;
  waitingFor: WaitingFor | null;
  /** Why it stopped, as the hook of the plugin noted it. */
  problem: StopError | null;
  /** When it entered this state, or null when that was before anyone looked. */
  since: string | null;
  startedAt: string | null;
  branch: string | null;
  taskRef: string | null;
  /** Opens it again. Null when another copy would get in its way. */
  command: string | null;
}

export interface Clash {
  projectId: string;
  kind: "folder" | "files";
  /** Keys of the sessions. */
  sessions: string[];
  files: string[];
}

export const STOP_ERRORS = ["rate_limit", "billing_error", "authentication_failed", "server_error", "unknown"] as const;
export type StopError = (typeof STOP_ERRORS)[number];
export interface Stop {
  error: string;
  at: number;
}

type Fields = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isSessionId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);

const WAITING: Record<string, WaitingFor> = { "permission prompt": "permission", "input needed": "input", "sandbox request": "sandbox", "worker request": "worker", "dialog open": "dialog" };

function statusOf(s: Fields): LiveStatus | null {
  const { state, status } = s;
  if (state === "stopped") return null;
  if (state === "failed") return "failed";
  if (state === "blocked" || status === "waiting") return "waiting";
  if (status === "busy" || (status === undefined && state === "working")) return "busy";
  return "idle";
}

/** Reads the answer of `claude agents --json`. Entries of another shape are left out. */
export function parseSessions(answer: unknown): RawSession[] {
  if (!Array.isArray(answer)) return [];
  return answer.filter(isFields).flatMap((s): RawSession[] => {
    const status = statusOf(s);
    if (typeof s["cwd"] !== "string" || status === null) return [];
    const sessionId = isSessionId(s["sessionId"]) ? s["sessionId"] : null;
    const attachId = typeof s["id"] === "string" && /^[A-Za-z0-9][\w-]{0,63}$/.test(s["id"]) ? s["id"] : null;
    const started = typeof s["startedAt"] === "number" ? new Date(s["startedAt"]) : null;
    return [
      {
        key: sessionId ?? attachId ?? `${String(s["pid"])}-${s["cwd"]}`,
        sessionId,
        attachId,
        name: typeof s["name"] === "string" && s["name"].trim() ? s["name"].trim() : null,
        cwd: s["cwd"],
        status,
        waitingFor: status === "waiting" ? (WAITING[String(s["waitingFor"])] ?? "other") : null,
        startedAt: started && !Number.isNaN(started.getTime()) ? started.toISOString() : null,
      },
    ];
  });
}

// ---- Following them over time ----

export interface Track {
  /** When the last list was read. */
  at: number;
  /** `missing`: not in the newest list, but it may still come back. */
  seen: Record<string, { session: RawSession; since: number | null; lastSeen: number; missing: boolean }>;
  /** Sessions that vanished while they worked or waited. */
  lost: Record<string, { session: RawSession; at: number }>;
}

/** An app that restarts takes a moment to bring its sessions back. */
const GONE_MS = 30_000;
/** After a longer break, such as a closed lid, nobody can tell when something happened. */
const BREAK_MS = 120_000;
/** Older trouble is no longer news. */
const FORGET_MS = 24 * 3_600_000;

export const NOTHING_SEEN: Track = { at: 0, seen: {}, lost: {} };

export function follow(track: Track, now: readonly RawSession[], at: number): Track {
  const watched = at - track.at < BREAK_MS;
  const seen: Track["seen"] = {};
  const lost: Track["lost"] = {};
  for (const session of now) {
    const before = track.seen[session.key];
    seen[session.key] = { session, lastSeen: at, missing: false, since: before?.session.status === session.status ? before.since : before && watched ? at : null };
  }
  for (const [key, before] of Object.entries(track.seen)) {
    // Closing a quiet session is normal, and without an id there is no way back to it.
    if (!watched || seen[key] || before.session.status === "idle" || before.session.status === "failed" || !before.session.sessionId) continue;
    if (before.missing && at - before.lastSeen > GONE_MS) lost[key] = { session: before.session, at: before.lastSeen };
    else seen[key] = { ...before, missing: true };
  }
  for (const [key, entry] of Object.entries(track.lost)) if (!seen[key] && at - entry.at < FORGET_MS) lost[key] = entry;
  return { at, seen, lost };
}

/** Sessions that use the machine and the AI plan right now. A quiet one costs nothing. */
export const atWork = (sessions: readonly { status: SessionStatus }[]): number => sessions.filter((s) => s.status === "busy" || s.status === "waiting").length;

// ---- What is shown ----

const ORDER: readonly SessionStatus[] = ["waiting", "stopped", "failed", "lost", "busy", "idle"];
export const needsPerson = (s: Pick<SessionInfo, "status">): boolean => ORDER.indexOf(s.status) < ORDER.indexOf("busy");

const quote = (text: string): string => (/^[\w@%+=:,./-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);
const last = (path: string): string => path.split("/").filter(Boolean).at(-1) ?? path;
const iso = (at: number | null): string | null => (at === null ? null : new Date(at).toISOString());

/** Only an answer without doubt counts. */
function taskOf(session: RawSession, place: Place | undefined, tasks: readonly Task[]): string | null {
  const own = tasks.filter((t) => t.projectId === place?.projectId && t.status !== "done");
  const byBranch = own.filter((t) => place?.branch && t.pr?.headRef === place.branch);
  if (byBranch.length === 1) return byBranch[0]?.ref ?? null;
  const numbers = new Set([...(session.name ?? "").matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])));
  const byNumber = numbers.size === 1 ? own.filter((t) => numbers.has(t.number)) : [];
  return byNumber.length === 1 ? (byNumber[0]?.ref ?? null) : null;
}

export interface SessionInput {
  track: Track;
  /** By the folder a session was started in. */
  places: Record<string, Place>;
  tasks: readonly Task[];
  stops: Record<string, Stop>;
  /** The program to put into commands. */
  claude: string;
  now: number;
}

export function sessionInfos({ track, places, tasks, stops, claude, now }: SessionInput): SessionInfo[] {
  const describe = (session: RawSession, status: SessionStatus, since: number | null, problem: StopError | null, command: string | null): SessionInfo => {
    const place = places[session.cwd];
    return {
      key: session.key,
      name: session.name,
      projectId: place?.projectId ?? null,
      folder: last(place?.folder ?? session.cwd),
      status,
      waitingFor: status === "waiting" ? session.waitingFor : null,
      problem,
      since: iso(since),
      startedAt: session.startedAt,
      branch: place?.branch ?? null,
      taskRef: taskOf(session, place, tasks),
      command,
    };
  };
  const live = Object.values(track.seen)
    .filter((e) => !e.missing)
    .map(({ session, since }) => {
      const attach = session.attachId ? `${quote(claude)} attach ${session.attachId}` : null;
      const stop = session.sessionId ? stops[session.sessionId] : undefined;
      if (session.status === "idle" && stop && now - stop.at < FORGET_MS) return describe(session, "stopped", stop.at, STOP_ERRORS.find((e) => e === stop.error) ?? "unknown", attach);
      return describe(session, session.status, since, null, attach);
    });
  const lost = Object.values(track.lost).map(({ session, at }) => describe(session, "lost", at, null, `cd ${quote(session.cwd)} && ${quote(claude)} --resume ${session.sessionId}`));
  return [...live, ...lost].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (b.since ?? b.startedAt ?? "").localeCompare(a.since ?? a.startedAt ?? ""));
}

/** Sessions that may undo each other's work. */
export function clashesOf(sessions: readonly RawSession[], places: Record<string, Place>): Clash[] {
  const trees = new Map<string, { place: Place; projectId: string; sessions: RawSession[] }>();
  for (const session of sessions) {
    const place = places[session.cwd];
    if (!place?.projectId) continue;
    const tree = trees.get(place.folder) ?? { place, projectId: place.projectId, sessions: [] };
    trees.set(place.folder, { ...tree, sessions: [...tree.sessions, session] });
  }
  const list = [...trees.values()];
  const folders = list.flatMap((tree): Clash[] => {
    const active = tree.sessions.filter((s) => s.status === "busy" || s.status === "waiting");
    return active.length > 1 ? [{ projectId: tree.projectId, kind: "folder", sessions: active.map((s) => s.key), files: [] }] : [];
  });
  const files = list.flatMap((a, i) =>
    list.slice(i + 1).flatMap((b): Clash[] => {
      const shared = a.projectId === b.projectId ? (a.place.changed ?? []).filter((f) => b.place.changed?.includes(f)) : [];
      return shared.length > 0 ? [{ projectId: a.projectId, kind: "files", sessions: [...a.sessions, ...b.sessions].map((s) => s.key), files: shared }] : [];
    }),
  );
  return [...folders, ...files];
}
