import { useCallback, useEffect, useRef, useState } from "react";
import { TOKEN_HEADER, type ApiFailure, type LaunchRequest, type Movable, type ServerState } from "../core/api.ts";
import type { Launch } from "../core/history.ts";
import type { Message, Priority, Task } from "../core/types.ts";

const POLL_MS = 5000;
/** While the server is loading from GitHub, so the answer shows up at once. */
const BUSY_POLL_MS = 600;
const token = document.querySelector<HTMLMetaElement>('meta[name="courtside-token"]')?.content ?? "";

export interface Failure {
  /** The task that could not be changed, or null for a refresh. */
  ref: string | null;
  detail: Message;
  reasons: Message[];
}
export type Problem = Omit<Failure, "ref">;
type Change = { status: Movable } | { priority: Priority };

const SERVER_GONE: Problem = { detail: { code: "error.server_gone" }, reasons: [] };

async function call(path: string, body?: unknown): Promise<ServerState> {
  let response: Response;
  try {
    response = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", [TOKEN_HEADER]: token }, body: JSON.stringify(body) });
  } catch {
    throw SERVER_GONE;
  }
  const value: unknown = await response.json().catch(() => null);
  if (response.ok && value) return value as ServerState;
  throw (value as ApiFailure | null)?.error ?? SERVER_GONE;
}

const isFailure = (error: unknown): error is Problem => typeof error === "object" && error !== null && "detail" in error && "reasons" in error;

export interface Store {
  state: ServerState | null;
  /** The local server does not answer. */
  gone: boolean;
  /** Each stays until it is dismissed or the same change is tried again. */
  failures: readonly Failure[];
  dismiss: (ref: string | null) => void;
  /** Tasks with a change on its way to GitHub. */
  pending: ReadonlySet<string>;
  /** The task as it will be if the pending change succeeds. */
  preview: (task: Task) => Task;
  refresh: () => Promise<void>;
  /** Forgets that a session stopped or vanished. */
  dismissSession: (key: string) => Promise<void>;
  /** Opens an approved session. Resolves to what was opened, or to the reason why not. */
  launch: (request: LaunchRequest) => Promise<Launch | Problem>;
  /** Resolves to true when GitHub accepted the change. */
  move: (ref: string, status: Movable, reason?: string) => Promise<boolean>;
  setPriority: (ref: string, priority: Priority) => Promise<boolean>;
}

export function useStore(): Store {
  const [state, setState] = useState<ServerState | null>(null);
  const [gone, setGone] = useState(false);
  const [failures, setFailures] = useState<readonly Failure[]>([]);
  const [changes, setChanges] = useState<ReadonlyMap<string, Change>>(new Map());
  /** Answers can arrive out of order. Only the newest question may set the state. */
  const asked = useRef(0);
  const shown = useRef(0);
  const busy = useRef(false);

  const ask = useCallback(async (path: string, body?: unknown): Promise<ServerState> => {
    let turn = (asked.current += 1);
    const next = await call(path, body);
    // The answer to a write is newer than any poll sent before it.
    if (body !== undefined) turn = asked.current += 1;
    setGone(false);
    if (turn < shown.current) return next;
    shown.current = turn;
    setState(next);
    busy.current = next.kind === "board" && next.refreshing;
    return next;
  }, []);

  const poll = useCallback(async (): Promise<void> => {
    try {
      await ask("/api/state");
    } catch (error) {
      setGone(true);
      if (!isFailure(error)) throw error;
    }
  }, [ask]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const next = async (): Promise<void> => {
      clearTimeout(timer);
      // A hidden tab stays silent, which also tells the server to rest.
      if (document.visibilityState === "visible") await poll();
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(() => void next(), busy.current ? BUSY_POLL_MS : POLL_MS);
    };
    const visible = (): void => void next();
    visible();
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [poll]);

  const dismiss = useCallback((ref: string | null) => setFailures((all) => all.filter((f) => f.ref !== ref)), []);

  const attempt = useCallback(
    async (path: string, body: unknown, ref: string | null): Promise<boolean> => {
      dismiss(ref);
      try {
        await ask(path, body);
        return true;
      } catch (error) {
        if (!isFailure(error)) throw error;
        setFailures((all) => [...all.filter((f) => f.ref !== ref), { ...error, ref }]);
        return false;
      }
    },
    [ask, dismiss],
  );

  const change = async (ref: string, field: "status" | "priority", body: object, expected: Change): Promise<boolean> => {
    setChanges((c) => new Map(c).set(ref, expected));
    const accepted = await attempt(`/api/tasks/${ref.replace("#", "/")}/${field}`, body, ref);
    setChanges((c) => new Map([...c].filter(([key, value]) => key !== ref || value !== expected)));
    return accepted;
  };

  return {
    state,
    gone,
    failures,
    dismiss,
    pending: new Set(changes.keys()),
    preview: (task) => ({ ...task, ...changes.get(task.ref) }),
    refresh: async () => void (await attempt("/api/refresh", {}, null)),
    dismissSession: async (key) => void (await attempt(`/api/sessions/${key}/dismiss`, {}, null)),
    launch: async (request) => {
      try {
        const next = await ask("/api/launch", request);
        return (next.kind === "board" ? next.launches[0] : undefined) ?? SERVER_GONE;
      } catch (error) {
        if (!isFailure(error)) throw error;
        return error;
      }
    },
    move: (ref, status, reason) => change(ref, "status", { status, ...(reason ? { reason } : {}) }, { status }),
    setPriority: (ref, priority) => change(ref, "priority", { priority }, { priority }),
  };
}
