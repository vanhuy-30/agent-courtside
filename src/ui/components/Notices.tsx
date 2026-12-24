import type { SetupState } from "../../core/api.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { openTaskRef, useAddress } from "../router.tsx";
import type { Failure } from "../store.ts";
import { CopyButton } from "./parts.tsx";

function Command({ text }: { text: string }) {
  const { t } = useWords();
  return (
    <span className="command">
      <code>{text}</code>
      <CopyButton text={text} label={t("ui.copy")} />
    </span>
  );
}

/** Everything that is wrong right now, above the page it affects. */
export function Notices() {
  const { t, message, clock } = useWords();
  const { state, gone, failures, dismiss } = useBoard();
  const open = openTaskRef(useAddress())?.toLowerCase();
  const { problem, repoProblems, updatedAt } = state;
  const shown = updatedAt ? t("ui.data_from", { time: clock(updatedAt) }) : "";
  return (
    <>
      {gone && (
        <div className="notice" role="status">
          <strong>{t("error.server_gone")}</strong> {shown} <Command text="~/.courtside/bin/courtside ui" />
        </div>
      )}
      {!gone && problem && (
        <div className="notice" role="status">
          <strong>{message(problem)}</strong> {shown} {problem.code === "error.gh_auth" && <Command text="gh auth login" />}
        </div>
      )}
      {!gone && repoProblems.length > 0 && (
        <div className="notice" role="status">
          <ul>
            {repoProblems.map((r) => (
              <li key={r.repo}>
                <strong>{r.repo}:</strong> {message(r.error)} {r.dataFrom ? t("ui.data_from", { time: clock(r.dataFrom) }) : t("ui.no_data")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {failures.filter((f) => f.ref === null || f.ref.toLowerCase() !== open).map((f) => <FailureNotice key={f.ref} failure={f} dismiss={dismiss} />)}
    </>
  );
}

export function FailureNotice({ failure, dismiss }: { failure: Failure; dismiss: (ref: string | null) => void }) {
  const { t, message } = useWords();
  return (
    <div className="notice" role="alert">
      <strong>{failure.ref ? t("ui.not_saved", { ref: failure.ref }) : t("ui.not_refreshed")}</strong> {message(failure.detail)}
      <ul>{failure.reasons.map((r, i) => <li key={i}>{message(r)}</li>)}</ul>
      <button type="button" className="act" onClick={() => dismiss(failure.ref)}>
        {t("ui.dismiss")}
      </button>
    </div>
  );
}

export function NoTasks() {
  const { t } = useWords();
  const project = useBoard().state.projects[0]?.id ?? "project-id";
  return (
    <section className="panel guide">
      <h2>{t("ui.empty.title")}</h2>
      <p>{t("ui.empty.text")}</p>
      <Command text={`/courtside:plan ${project} ${t("ui.empty.goal")}`} />
      <p>{t("ui.empty.init")}</p>
      <Command text={`~/.courtside/bin/courtside init ${project}`} />
    </section>
  );
}

export function Setup({ state }: { state: SetupState }) {
  const { t, message } = useWords();
  return (
    <main className="panel guide">
      <h2>{t(`ui.setup.${state.step}`)}</h2>
      {state.error && (
        <>
          <p>{message(state.error.detail)}</p>
          <ul>{state.error.reasons.map((r, i) => <li key={i}>{message(r)}</li>)}</ul>
        </>
      )}
      {state.step === "config" && (
        <>
          <p>{t("ui.setup.run")}</p>
          <Command text={state.command} />
        </>
      )}
      <p>{t(`ui.setup.${state.step}_edit`)}</p>
      <Command text={state.configPath} />
      <p className="muted">{t("ui.setup.auto")}</p>
    </main>
  );
}
