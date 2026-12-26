import { useId, useMemo, useState, type ReactNode } from "react";
import type { BoardState, LaunchRequest } from "../../core/api.ts";
import { PROMPT_LIMIT } from "../../core/api.ts";
import { draftOf, goalWork, keyOf, pullWork, sourceWork, taskWork, type Work, type WorkSource } from "../../core/draft.ts";
import { EFFORTS, MODELS, type Effort, type Launch, type Model } from "../../core/history.ts";
import { atWork } from "../../core/sessions.ts";
import type { Message } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { closePanel, openDraft, useAddress } from "../router.tsx";
import type { Problem } from "../store.ts";
import { Dialog } from "./Dialog.tsx";
import { Command } from "./parts.tsx";

/** Limits a person may decide to pass. Everything else has to be solved first. */
const PASSABLE = new Set(["error.over_limit", "error.no_capacity"]);

function findWork(source: WorkSource, state: BoardState): Work | null {
  const same = (ref: string) => (other: string): boolean => other.toLowerCase() === ref.toLowerCase();
  if (source.kind === "goal") return goalWork("", null);
  if (source.kind === "task") {
    const task = state.tasks.find((t) => same(source.ref)(t.ref));
    return task ? taskWork(task) : null;
  }
  if (source.kind === "source") {
    const task = state.sources.find((s) => s.id === source.sourceId)?.tasks.find((t) => t.id === source.id);
    return task ? sourceWork(task) : null;
  }
  const isIt = (pr: { repo: string; number: number }): boolean => same(source.ref)(`${pr.repo}#${pr.number}`);
  const task = state.tasks.find((t) => t.pr && isIt(t.pr));
  if (task?.pr) return pullWork(task.pr, task, task.projectId);
  const pull = state.pulls.find((p) => isIt(p.pr));
  return pull ? pullWork(pull.pr, null, pull.projectId) : null;
}

export function DraftPanel() {
  const { t } = useWords();
  const { state } = useBoard();
  const address = useAddress();
  const source = openDraft(address);
  const work = source && findWork(source, state);
  const close = (): void => closePanel(address);
  return (
    <Dialog open={source !== null} onClose={close} className="sheet" labelledBy="draft-title">
      <div className="sheet-top">
        <span className="muted">{t("ui.draft.sheet")}</span>
        <button type="button" className="act" onClick={close}>
          {t("ui.close")}
        </button>
      </div>
      {/* It keeps the work as it was when the draft opened, so what is approved is what was read. */}
      {work ? <Form key={address.searchParams.get("draft")} initial={work} /> : <h2 id="draft-title">{t(state.updatedAt ? "ui.draft.missing" : state.refreshing ? "ui.loading" : "ui.no_data")}</h2>}
    </Dialog>
  );
}

function Form({ initial }: { initial: Work }) {
  const { t, message, since } = useWords();
  const { state, locked, launch } = useBoard();
  const id = useId();
  const [frozen] = useState(initial);
  const [goal, setGoal] = useState("");
  const [projectId, setProjectId] = useState(frozen.projectId ?? (state.projects.length === 1 ? (state.projects[0]?.id ?? "") : ""));
  const [model, setModel] = useState<Model | null>(null);
  const [effort, setEffort] = useState<Effort | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [opened, setOpened] = useState<Launch | null>(null);

  const typed = frozen.source.kind === "goal";
  const project = state.projects.find((p) => p.id === projectId);
  const work = useMemo(() => (typed ? goalWork(goal, projectId) : frozen), [typed, goal, projectId, frozen]);
  const draft = useMemo(() => (project && work.title ? draftOf(work, project, state.history) : null), [project, work, state.history]);
  if (opened) return <Opened launch={opened} />;

  const key = keyOf(frozen.source);
  const earlier = key === null ? undefined : state.launches.find((l) => l.key === key && (l.kind === "review") === (frozen.pull !== null));
  const count = atWork(state.sessions);
  const known: Message[] = [
    ...(count >= state.limits.running_tasks ? [{ code: "error.over_limit", params: { count, limit: state.limits.running_tasks } }] : []),
    ...(earlier ? [{ code: "draft.already", params: { time: since(earlier.at) } }] : []),
    ...(frozen.source.kind === "task" ? (state.next.skipped.find((s) => s.ref === key)?.reasons ?? []) : []),
  ];
  // The answer of the server already says it.
  const warnings = known.filter((w) => w.code !== problem?.detail.code);
  const force = known.length > 0 || (problem !== null && PASSABLE.has(problem.detail.code));
  const text = prompt ?? draft?.prompt ?? "";

  const send = async (): Promise<void> => {
    if (!draft || !project || sending) return;
    const request: LaunchRequest = { source: frozen.source, projectId: project.id, name: draft.name, kind: draft.kind, size: draft.size, risky: draft.risks.some((r) => r !== "dependencies"), model: model ?? draft.model, effort: effort ?? draft.effort, prompt: text, force };
    setSending(true);
    setProblem(null);
    const result = await launch(request);
    setSending(false);
    if ("detail" in result) setProblem(result);
    else setOpened(result);
  };

  return (
    <form
      className="draft"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <h2 id="draft-title">{typed ? t("ui.draft.goal") : frozen.title}</h2>
      {(typed || frozen.projectId === null) && (
        <Field id={`${id}-project`} label={t("ui.draft.project")}>
          <select id={`${id}-project`} value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
            <option value="">{t("ui.draft.choose")}</option>
            {state.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {typed && (
        <Field id={`${id}-goal`} label={t("ui.draft.what")}>
          <textarea
            id={`${id}-goal`}
            rows={4}
            value={goal}
            required
            onChange={(e) => {
              setGoal(e.target.value);
              setPrompt(null);
            }}
          />
        </Field>
      )}
      {draft && (
        <>
          <dl className="facts">
            <Fact name={t("ui.draft.kind")}>
              {t(`draft.kind.${draft.kind}`)} · {t("ui.size", { size: draft.size.toUpperCase() })}
            </Fact>
            {draft.risks.length > 0 && <Fact name={t("ui.draft.risks")}>{draft.risks.map((r) => t(`pack.risk.${r}`)).join(", ")}</Fact>}
            <Fact name={t("ui.draft.tests")}>{t(`draft.tests.${draft.tests}`)}</Fact>
            {frozen.source.kind !== "pull" && <Fact name={t("ui.draft.review")}>{t(draft.review ? "draft.review.separate" : "draft.review.self")}</Fact>}
          </dl>
          {draft.proposed.length > 0 && (
            <section>
              <h3>{t("ui.draft.proposed")}</h3>
              <ul>
                {draft.proposed.map((s) => (
                  <li key={s}>{t(`draft.proposal.${s.toLowerCase().replaceAll(" ", "_")}`)}</li>
                ))}
              </ul>
            </section>
          )}
          <div className="choices">
            <Field id={`${id}-model`} label={t("ui.draft.model")}>
              <select id={`${id}-model`} value={model ?? draft.model} onChange={(e) => setModel(e.target.value as Model)}>
                {MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m === "default" ? t("ui.draft.default") : m}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={`${id}-effort`} label={t("ui.draft.effort")}>
              <select id={`${id}-effort`} value={effort ?? draft.effort} onChange={(e) => setEffort(e.target.value as Effort)}>
                {EFFORTS.map((m) => (
                  <option key={m} value={m}>
                    {m === "default" ? t("ui.draft.default") : m}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="muted">
            {t("ui.draft.suggested", { model: draft.model, effort: draft.effort })} {draft.why.map(message).join(" ")}
          </p>
          <Field id={`${id}-prompt`} label={t("ui.draft.prompt")}>
            <textarea id={`${id}-prompt`} className="prompt" rows={14} value={text} maxLength={PROMPT_LIMIT} required onChange={(e) => setPrompt(e.target.value)} />
          </Field>
          {warnings.length > 0 && (
            <div className="notice">
              <ul>{warnings.map((w, i) => <li key={i}>{message(w)}</li>)}</ul>
            </div>
          )}
        </>
      )}
      {problem && (
        <div className="notice" role="alert">
          <strong>{message(problem.detail)}</strong>
          <ul>{problem.reasons.map((r, i) => <li key={i}>{message(r)}</li>)}</ul>
        </div>
      )}
      <button type="submit" className="act strong" disabled={!draft || text.trim() === "" || sending || (locked && frozen.source.kind === "task")}>
        {t(sending ? "ui.draft.opening" : force ? "ui.draft.force" : "ui.draft.approve")}
      </button>
      <p className="muted note">{t("ui.draft.note")}</p>
    </form>
  );
}

function Opened({ launch }: { launch: Launch }) {
  const { t } = useWords();
  const { sessions } = useBoard().state;
  const command = launch.session && (sessions.find((s) => s.command?.endsWith(` attach ${launch.session}`))?.command ?? `claude attach ${launch.session}`);
  return (
    <div role="status" className="draft">
      <h2 id="draft-title">{t("ui.draft.opened")}</h2>
      <p>{t("ui.draft.opened_text")}</p>
      {command && <Command text={command} />}
    </div>
  );
}

const Field = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => (
  <div className="field">
    <label htmlFor={id}>{label}</label>
    {children}
  </div>
);

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);
