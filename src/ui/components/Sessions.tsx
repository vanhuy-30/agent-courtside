import type { SessionInfo } from "../../core/sessions.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import type { Notifications } from "../notify.ts";
import { draftAddress, Link, taskAddress, useAddress } from "../router.tsx";
import { CopyButton, Face, Place, useCode, useColour } from "./parts.tsx";

const FILES_SHOWN = 3;

/** Every Claude Code session on this machine, with or without a task. */
export function Sessions({ notifications }: { notifications: Notifications }) {
  const { t, message } = useWords();
  const { sessions, clashes, sessionsProblem, canLaunch } = useBoard().state;
  const address = useAddress();
  const code = useCode();
  return (
    <section className="panel list" aria-labelledby="sessions-title">
      <div className="head">
        <h2 id="sessions-title">{t("ui.sessions", { count: sessions.length })}</h2>
        <div className="row">
          <NotifyButton notifications={notifications} />
          {canLaunch && (
            <Link className="act strong" href={draftAddress(address, { kind: "goal" })} panel>
              {t("ui.draft.new")}
            </Link>
          )}
        </div>
      </div>
      {sessionsProblem && <p className="muted">{message(sessionsProblem)}</p>}
      {!sessionsProblem && sessions.length === 0 && <p className="muted">{t("session.none")}</p>}
      {clashes.map((c) => (
        <p key={[c.kind, ...c.sessions].join()} className="warning">
          {code(c.projectId)}: {t(`clash.${c.kind}`, { count: c.kind === "folder" ? c.sessions.length : c.files.length, files: c.files.slice(0, FILES_SHOWN).join(", ") })}
        </p>
      ))}
      <ol>
        {sessions.map((s) => (
          <Line key={s.key} session={s} />
        ))}
      </ol>
    </section>
  );
}

function Line({ session: s }: { session: SessionInfo }) {
  const { t, since } = useWords();
  const address = useAddress();
  const colour = useColour();
  const why = s.waitingFor ?? s.problem;
  const urgent = s.status !== "busy" && s.status !== "idle";
  const opened = s.startedAt && t("session.opened", { time: since(s.startedAt) });
  return (
    <li style={s.projectId ? colour(s.projectId) : undefined} data-person={s.key}>
      <Face projectId={s.projectId} />
      <div>
        <Place projectId={s.projectId} folder={s.folder} /> <span className={urgent ? "why" : s.status === "busy" ? "go" : "muted"}>{t(`session.status.${s.status}`)}</span>
        <div className="name">{s.name ?? t("session.unnamed")}</div>
        <div className="muted">{[why && t(`session.why.${why}`), s.since && since(s.since), opened, s.branch].filter(Boolean).join(" · ")}</div>
        {s.taskRef && (
          <Link href={taskAddress(address, s.taskRef)} panel>
            {s.taskRef}
          </Link>
        )}
      </div>
    </li>
  );
}

function NotifyButton({ notifications: { state, toggle } }: { notifications: Notifications }) {
  const { t } = useWords();
  if (state === "unsupported") return null;
  if (state === "blocked") return <span className="muted">{t("ui.notify.blocked")}</span>;
  return (
    <button type="button" className="act" onClick={toggle}>
      {t(state === "on" ? "ui.notify.off" : "ui.notify.on")}
    </button>
  );
}

/** What can be done about a session from here: a safe command, or its name to look for. */
export function SessionAction({ session }: { session: SessionInfo }) {
  const { t } = useWords();
  const board = useBoard();
  return (
    <div className="row">
      {session.command ? <CopyButton text={session.command} label={t("ui.session.copy_command")} /> : session.name && <CopyButton text={session.name} label={t("ui.session.copy_name")} />}
      {(session.status === "stopped" || session.status === "lost") && (
        <button type="button" className="act quiet" onClick={() => void board.dismissSession(session.key)}>
          {t("ui.dismiss")}
        </button>
      )}
    </div>
  );
}
