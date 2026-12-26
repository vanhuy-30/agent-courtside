import type { Zone } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { Link, taskAddress, useAddress } from "../router.tsx";
import { Face, Tag, useColour, useMeta } from "./parts.tsx";

const SHOWN = 8;
const STEPS: readonly Zone[] = ["perimeter", "mid", "paint", "rim"];
const stepOf = (zone: Zone | null): number => (zone ? STEPS.indexOf(zone) : -1);

/** Every task on its way, the one closest to the merge first. */
export function Work() {
  const { t } = useWords();
  const { tasks } = useBoard().state;
  const address = useAddress();
  const colour = useColour();
  const meta = useMeta();
  const moving = tasks.filter((x) => x.zone !== null).sort((a, b) => stepOf(b.zone) - stepOf(a.zone) || Date.parse(a.since) - Date.parse(b.since));
  return (
    <section className="panel list work" aria-labelledby="work-title">
      <h2 id="work-title">{t("ui.work", { count: moving.length })}</h2>
      {moving.length === 0 && <p className="muted">{t("ui.work_none")}</p>}
      <ol>
        {moving.slice(0, SHOWN).map((task) => (
          <li key={task.ref} data-person={task.ref} style={colour(task.projectId)}>
            <Face projectId={task.projectId} />
            <div>
              <Tag task={task} />
              <Link href={taskAddress(address, task.ref)} panel>
                {task.title}
              </Link>
              <div className="muted">{meta(task)}</div>
            </div>
            <div className="way">
              <span title={t(`ui.zone.${task.zone ?? "mid"}_hint`)}>{t(`ui.zone.${task.zone ?? "mid"}`)}</span>
              <i aria-hidden="true">
                {STEPS.map((zone, i) => (
                  <b key={zone} className={i < stepOf(task.zone) ? "past" : i === stepOf(task.zone) ? "now" : undefined} />
                ))}
              </i>
            </div>
          </li>
        ))}
      </ol>
      {moving.length > SHOWN && (
        <Link className="act more" href="/board">
          {t("ui.court.more", { count: moving.length - SHOWN })}
        </Link>
      )}
    </section>
  );
}
