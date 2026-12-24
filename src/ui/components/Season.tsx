import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { Link } from "../router.tsx";
import { useColour } from "./parts.tsx";

export function Season() {
  const { t, since } = useWords();
  const { projects } = useBoard().state;
  const colour = useColour();
  return (
    <>
      <h2 className="hidden">{t("ui.nav.season")}</h2>
      {/* It scrolls sideways on narrow screens, so the keyboard must reach it. */}
      <div className="scroll panel" role="region" aria-label={t("ui.nav.season")} tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t("ui.season.project")}</th>
              <th scope="col">{t("ui.season.stack")}</th>
              {(["backlog", "ready", "doing", "review", "blocked"] as const).map((s) => (
                <th key={s} scope="col" className="n">
                  {t(`status.${s}`)}
                </th>
              ))}
              <th scope="col" className="n">{t("ui.score.done")}</th>
              <th scope="col">{t("ui.season.activity")}</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  <span className="tag" style={colour(p.id)}>{p.code}</span> <Link href={`/board?project=${p.id}`}>{p.name}</Link>
                  {!p.active && <span className="muted"> · {t("ui.season.off")}</span>}
                </th>
                <td>{t(`ui.stack.${p.stack}`)}</td>
                {(["backlog", "ready", "doing", "review", "blocked"] as const).map((s) => (
                  <td key={s} className="n">
                    {p.counts[s]}
                  </td>
                ))}
                <td className="n">{p.doneThisWeek}</td>
                <td>{p.lastActivity ? t("time.ago", { time: since(p.lastActivity) }) : t("ui.season.never")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
