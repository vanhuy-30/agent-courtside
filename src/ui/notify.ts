import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardState, SessionNews } from "../core/api.ts";
import { needsPerson, type SessionInfo } from "../core/sessions.ts";
import type { Words } from "./i18n.ts";

const KEY = "courtside.notify";
/** Browsers slow this down to once a minute in a tab that has been hidden for a while. */
const HIDDEN_POLL_MS = 15_000;

export interface Notifications {
  state: "unsupported" | "blocked" | "off" | "on";
  toggle: () => void;
}

function wanted(): boolean {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

function remember(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Without storage it lasts until the page is closed.
  }
}

/** Tells the person when a session starts to need them while they look elsewhere. */
export function useNotifications(state: BoardState, { t }: Words): Notifications {
  const supported = "Notification" in window;
  const [on, setOn] = useState(() => supported && Notification.permission === "granted" && wanted());
  const [blocked, setBlocked] = useState(() => supported && Notification.permission === "denied");
  /** Sessions that already needed the person, or null before the first look. */
  const known = useRef<ReadonlySet<string> | null>(null);

  const tell = useRef<(sessions: readonly SessionInfo[]) => void>(() => undefined);
  useEffect(() => {
    tell.current = (sessions) => {
      const urgent = sessions.filter(needsPerson);
      const before = known.current;
      known.current = new Set(urgent.map((s) => `${s.key} ${s.status}`));
      if (!on || before === null || (document.visibilityState === "visible" && document.hasFocus())) return;
      for (const s of urgent) {
        if (before.has(`${s.key} ${s.status}`)) continue;
        const project = state.projects.find((p) => p.id === s.projectId)?.name ?? s.folder;
        const why = s.waitingFor ?? s.problem ?? s.status;
        // The tag keeps two open tabs from saying the same thing twice.
        const note = new Notification(project, { body: t(`need.session.${why}`, { name: s.name ?? s.folder }), tag: s.key });
        note.onclick = () => {
          window.focus();
          note.close();
        };
      }
    };
  });
  useEffect(() => {
    // Without an answer nothing is known, so what was told before still counts.
    if (!state.sessionsProblem) tell.current(state.sessions);
  }, [state.sessions, state.sessionsProblem]);

  // The board itself rests while the tab is hidden. Only the sessions are asked for then.
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") return;
      void fetch("/api/sessions")
        .then((r) => (r.ok ? (r.json() as Promise<SessionNews>) : null))
        .then((news) => news?.sessions && tell.current(news.sessions))
        .catch(() => undefined);
    }, HIDDEN_POLL_MS);
    return () => clearInterval(timer);
  }, [on]);

  const toggle = useCallback((): void => {
    if (on) {
      remember(false);
      setOn(false);
      return;
    }
    void Notification.requestPermission().then((permission) => {
      remember(permission === "granted");
      setOn(permission === "granted");
      setBlocked(permission === "denied");
    });
  }, [on]);

  return { state: !supported ? "unsupported" : blocked ? "blocked" : on ? "on" : "off", toggle };
}
