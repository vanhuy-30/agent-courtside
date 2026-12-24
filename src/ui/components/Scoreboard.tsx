import type { HeavyJob } from "../../core/api.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";

function Score({ label, value, limit }: { label: string; value: number; limit: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={value >= limit ? "full" : undefined}>
        {value}
        <small>/{limit}</small>
      </dd>
    </div>
  );
}

export function Scoreboard() {
  const { t, since } = useWords();
  const { counts, limits, memory, heavy } = useBoard().state;
  const jobLine = (job: HeavyJob): string => `${job.where} · ${job.command}`;
  const first = heavy.running[0] ?? heavy.waiting[0];
  const running = heavy.running.length - 1;
  const waiting = heavy.waiting.length - (heavy.running.length ? 0 : 1);
  return (
    <dl className="score">
      <Score label={t("ui.score.running")} value={counts.running} limit={limits.running_tasks} />
      <Score label={t("ui.score.projects")} value={counts.activeProjects} limit={limits.active_projects} />
      <Score label={t("ui.score.review")} value={counts.reviewQueue} limit={limits.review_queue} />
      <div>
        <dt>{t("ui.score.done")}</dt>
        <dd>{counts.doneThisWeek}</dd>
      </div>
      <div>
        <dt>{t("ui.score.memory")}</dt>
        <dd className={["warning", "critical", "low"].includes(memory.level) ? "word full" : "word"}>{t(`memory.${memory.level}`)}</dd>
      </div>
      <div>
        <dt>{t("ui.score.heavy", { used: heavy.running.length, capacity: heavy.capacity })}</dt>
        <dd className="job">
          {first ? (
            <>
              <span className="clip" title={jobLine(first)}>
                {jobLine(first)}
              </span>
              <span className="clip">
                {t(`ui.job.${first.reason}`, { time: since(first.since) })}
                {running > 0 && `, ${t("ui.job.others", { count: running })}`}
                {waiting > 0 && `, ${t("ui.job.waiting", { count: waiting })}`}
              </span>
            </>
          ) : (
            t("ui.job.none")
          )}
        </dd>
      </div>
    </dl>
  );
}
