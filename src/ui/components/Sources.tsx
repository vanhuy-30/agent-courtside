import { useState } from "react";
import type { SourceState } from "../../core/api.ts";
import { keyOf, type WorkSource } from "../../core/draft.ts";
import type { SourceTask } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { draftAddress, Link, useAddress } from "../router.tsx";
import { Place, useColour } from "./parts.tsx";

const SHOWN = 8;

/** Tasks that the person's own connectors deliver. */
export function Sources() {
  const { t, message } = useWords();
  const { sources } = useBoard().state;
  const [all, setAll] = useState(false);
  if (sources.length === 0) return null;
  const tasks = sources.flatMap((source) => source.tasks.map((task) => ({ source, task })));
  return (
    <section className="panel list bench" aria-labelledby="sources-title">
      <h2 id="sources-title">{t("ui.sources", { count: tasks.length })}</h2>
      {sources.map((s) => (
        <div key={s.id}>
          {s.problem && <p className="warning">{message(s.problem)}</p>}
          {s.skipped > 0 && (
            <p className="muted">
              {s.name}: {t("ui.sources.skipped", { count: s.skipped })}
            </p>
          )}
          {!s.problem && s.updatedAt && s.tasks.length === 0 && (
            <p className="muted">
              {s.name}: {t("ui.sources.none")}
            </p>
          )}
        </div>
      ))}
      <ol>
        {(all ? tasks : tasks.slice(0, SHOWN)).map(({ source, task }) => (
          <Line key={`${source.id} ${task.id}`} source={source} task={task} />
        ))}
      </ol>
      {tasks.length > SHOWN && !all && (
        <button type="button" className="act more" onClick={() => setAll(true)}>
          {t("ui.sources.all", { count: tasks.length })}
        </button>
      )}
    </section>
  );
}

function Line({ source, task }: { source: SourceState; task: SourceTask }) {
  const { t, since } = useWords();
  const { canLaunch, launches } = useBoard().state;
  const address = useAddress();
  const colour = useColour();
  const work: WorkSource = { kind: "source", sourceId: source.id, id: task.id };
  const opened = launches.find((l) => l.key === keyOf(work));
  return (
    <li style={task.projectId ? colour(task.projectId) : undefined} className={task.projectId ? undefined : "other"}>
      <Place projectId={task.projectId} folder={t("ui.sources.no_project")} />
      <div className="name">{task.url ? <a href={task.url} target="_blank" rel="noreferrer nofollow">{task.title}</a> : task.title}</div>
      <div className="muted">{[source.name, task.id, task.status].filter(Boolean).join(" · ")}</div>
      {opened && <div className="go">{t("ui.sources.opened", { time: since(opened.at) })}</div>}
      {canLaunch && (
        <Link className="act" href={draftAddress(address, work)} panel>
          {t("ui.draft.make")}
          <span className="hidden"> {task.id}</span>
        </Link>
      )}
    </li>
  );
}
