import type { Need } from "../../core/summary.ts";
import type { Task } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { Link, taskAddress, useAddress } from "../router.tsx";
import { Tag } from "./parts.tsx";

export function Needs() {
  const { t } = useWords();
  const { needs, tasks } = useBoard().state;
  return (
    <aside className="panel need" aria-labelledby="needs-title">
      <h2 id="needs-title">{t("ui.needs", { count: needs.length })}</h2>
      {needs.length === 0 && <p className="nothing muted">{t("ui.needs_none")}</p>}
      <ol>
        {needs.map((need) => (
          <NeedLine key={need.ref ?? need.kind} need={need} task={tasks.find((x) => x.ref === need.ref)} />
        ))}
      </ol>
    </aside>
  );
}

function NeedLine({ need, task }: { need: Need; task: Task | undefined }) {
  const { t, message, since } = useWords();
  const why = need.kind === "fouls" ? t("ui.need.fouls", { count: task?.pr?.fouls ?? 0 }) : t(`ui.need.${need.kind}`);
  const causes = [...(task?.pr?.failingChecks.slice(0, 3) ?? []), ...(task?.pr?.review === "changes" ? [t("review.changes")] : [])];
  return (
    <li>
      {task && <Tag task={task} />} <span className="why">{why}</span>
      <p>
        {message(need.detail)}
        {need.kind === "fouls" && causes.length > 0 && ` (${causes.join(", ")})`}
        {task && (need.kind === "review" || need.kind === "stale" || need.kind === "merge") && <span className="muted"> · {since(task.since)}</span>}
      </p>
      {task && <Action need={need} task={task} />}
    </li>
  );
}

function Action({ need, task }: { need: Need; task: Task }) {
  const { t } = useWords();
  const address = useAddress();
  const about = <span className="hidden"> {task.ref}</span>;
  const pr = task.pr;
  if ((need.action === "open_pr" || need.action === "open_checks") && pr) {
    return (
      <a className="act" href={need.action === "open_checks" ? `${pr.url}/checks` : pr.url} target="_blank" rel="noreferrer">
        {t(`ui.action.${need.action}`)}
        {about}
      </a>
    );
  }
  return (
    <Link className="act" href={taskAddress(address, task.ref)} panel>
      {t(need.action === "reply" ? "ui.action.reply" : "ui.action.open_task")}
      {about}
    </Link>
  );
}
