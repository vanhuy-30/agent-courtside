import { useRef, useState, type ReactNode } from "react";
import type { Movable } from "../../core/api.ts";
import { assignmentSheet } from "../../core/sheet.ts";
import type { Task } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { closePanel, draftAddress, Link, openTaskRef, useAddress } from "../router.tsx";
import { Dialog } from "./Dialog.tsx";
import { Markdown } from "./Markdown.tsx";
import { FailureNotice } from "./Notices.tsx";
import { Pack } from "./Pack.tsx";
import { CopyButton, Tag } from "./parts.tsx";
import { Reason } from "./Reason.tsx";

export function TaskPanel() {
  const { t } = useWords();
  const board = useBoard();
  const address = useAddress();
  const ref = openTaskRef(address);
  const found = board.state.tasks.find((x) => x.ref.toLowerCase() === ref?.toLowerCase());
  return (
    <Dialog open={ref !== null} onClose={() => closePanel(address)} className="sheet" labelledBy="task-title">
      <div className="sheet-top">
        {found ? <Tag task={found} /> : <span className="muted">{ref}</span>}
        <button type="button" className="act" onClick={() => closePanel(address)}>
          {t("ui.close")}
        </button>
      </div>
      {found ? <Details task={board.preview(found)} asking={found.status === "blocked"} /> : <h2 id="task-title">{t(board.state.updatedAt ? "ui.task_missing" : board.state.refreshing ? "ui.loading" : "ui.no_data")}</h2>}
    </Dialog>
  );
}

/** `asking` follows GitHub, not the preview, so a typed answer is still there when sending fails. */
function Details({ task, asking }: { task: Task; asking: boolean }) {
  const { t, message, since } = useWords();
  const board = useBoard();
  const agent = board.state.agents[task.ref];
  const sessions = board.state.sessions.filter((s) => s.taskRef === task.ref);
  const skipped = board.state.next.skipped.find((s) => s.ref === task.ref);
  const address = useAddress();
  // Work with an open pull request already has its session. Changes to it belong there.
  const canStart = board.state.canLaunch && task.pr === null && task.readyProblems.length === 0 && ["backlog", "ready", "doing"].includes(task.status);
  const title = useRef<HTMLHeadingElement>(null);
  const busy = board.locked || board.pending.has(task.ref);
  return (
    <>
      <h2 id="task-title" ref={title} tabIndex={-1}>
        {task.title}
      </h2>
      {task.warnings.map((w) => (
        <p key={w.code} className="warning">
          {message(w)}
        </p>
      ))}
      {board.failures.filter((f) => f.ref === task.ref).map((f) => <FailureNotice key={f.ref} failure={f} dismiss={board.dismiss} />)}
      {asking && (
        <section className="blocked">
          <h3>{t("ui.need.blocked")}</h3>
          <p>{task.blockedReason ?? t("need.blocked_no_reason")}</p>
          <Reason label={t("ui.reply.label")} button={t("ui.reply.send")} disabled={busy} send={(text) => board.move(task.ref, "ready", text)} />
        </section>
      )}
      <dl className="facts">
        <Fact name={t("ui.fact.status")}>
          {t(`status.${task.status}`)}
          {task.zone && `, ${t(`ui.zone.${task.zone}`).toLowerCase()}`} · {since(task.since)}
        </Fact>
        <Fact name={t("ui.fact.size")}>{task.size ? task.size.toUpperCase() : t("ui.no_size")}</Fact>
        {task.pr && (
          <>
            <Fact name={t("ui.fact.pr")}>
              <a href={task.pr.url} target="_blank" rel="noreferrer">#{task.pr.number} {task.pr.title}</a>
              {task.pr.isDraft && ` (${t("ui.draft")})`}
            </Fact>
            <Fact name={t("ui.fact.ci")}>
              {t(`ci.${task.pr.ci}`)}
              {task.pr.failingChecks.length > 0 && `: ${task.pr.failingChecks.join(", ")}`}
            </Fact>
            <Fact name={t("ui.fact.review")}>{t(`review.${task.pr.review}`)}</Fact>
            <Fact name={t("ui.fact.fouls")}>{task.pr.fouls}</Fact>
          </>
        )}
        {agent && (
          <Fact name={t("ui.fact.agent")}>
            {agent.name} · {t.has(`agent.${agent.status}`) ? t(`agent.${agent.status}`) : agent.status}
            {agent.lastActivity && ` · ${t("time.ago", { time: since(agent.lastActivity) })}`}
          </Fact>
        )}
        {sessions.length > 0 && (
          <Fact name={t("ui.fact.sessions")}>
            {sessions.map((s) => (
              <div key={s.key}>
                {s.name ?? t("session.unnamed")} · {t(`session.status.${s.status}`)}
              </div>
            ))}
          </Fact>
        )}
      </dl>
      <div className="row">
        {canStart && (
          <Link className="act strong" href={draftAddress(address, { kind: "task", ref: task.ref })} panel>
            {t("ui.draft.make_task")}
          </Link>
        )}
        <CopyButton text={assignmentSheet(task)} label={t("ui.copy_sheet")} className={canStart ? "act" : "act strong"} />
        <a className="act" href={task.url} target="_blank" rel="noreferrer">
          {t("ui.open_issue")}
        </a>
      </div>
      {task.pr && <Pack pr={task.pr} task={task} />}
      {task.status !== "done" && <Controls task={task} onMoved={() => title.current?.focus()} />}
      {skipped && (
        <section>
          <h3>{t("ui.not_yet")}</h3>
          <ul>{skipped.reasons.map((r, i) => <li key={i}>{message(r)}</li>)}</ul>
        </section>
      )}
      {task.status === "backlog" && task.readyProblems.length > 0 && (
        <section>
          <h3>{t("ui.before_ready")}</h3>
          <ul>{task.readyProblems.map((r, i) => <li key={i}>{message(r)}</li>)}</ul>
        </section>
      )}
      <Markdown text={task.body} />
    </>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

/** While a change is on its way the buttons only look disabled, so the pressed one keeps the focus. */
function Controls({ task, onMoved }: { task: Task; onMoved: () => void }) {
  const { t } = useWords();
  const board = useBoard();
  const [blocking, setBlocking] = useState(false);
  const saving = board.pending.has(task.ref);
  const off = { disabled: board.locked, "aria-disabled": saving || undefined };
  // An open pull request decides that a task is Doing or in Review. Only Blocked overrides it.
  const targets: Movable[] = task.pr && task.status !== "blocked" ? ["blocked"] : (["backlog", "ready", "blocked"] as const).filter((s) => s !== task.status);
  const choose = (status: Movable): void => {
    if (saving) return;
    if (status === "blocked") return setBlocking(!blocking);
    void board.move(task.ref, status);
    onMoved(); // The pressed button goes away.
  };
  return (
    <div className="controls">
      <div className="row" role="group" aria-label={t("ui.fact.priority")}>
        <span className="muted">{t("ui.fact.priority")}</span>
        {(["p0", "p1", "p2"] as const).map((p) => (
          <button key={p} type="button" className="act" aria-pressed={task.priority === p} {...off} onClick={() => !saving && task.priority !== p && void board.setPriority(task.ref, p)}>
            {p.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="row" role="group" aria-label={t("ui.move")}>
        <span className="muted">{t("ui.move")}</span>
        {targets.map((s) => (
          <button key={s} type="button" className="act" {...off} aria-expanded={s === "blocked" ? blocking : undefined} onClick={() => choose(s)}>
            {t(`status.${s}`)}
          </button>
        ))}
      </div>
      {blocking && task.status !== "blocked" && (
        <Reason
          label={t("ui.block.label")}
          button={t("ui.block.send")}
          disabled={board.locked || saving}
          cancel={() => setBlocking(false)}
          send={async (text) => {
            const sent = await board.move(task.ref, "blocked", text);
            if (sent) setBlocking(false);
            return sent;
          }}
        />
      )}
    </div>
  );
}
