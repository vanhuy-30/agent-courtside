import type { PullInfo } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { closePanel, Link, openPullRef, pullAddress, useAddress } from "../router.tsx";
import { Dialog } from "./Dialog.tsx";
import { Pack } from "./Pack.tsx";
import { Face, Tag, useColour } from "./parts.tsx";

const refOf = ({ pr }: PullInfo): string => `${pr.repo}#${pr.number}`;

/** Open pull requests that no task explains. They wait for a review just the same. */
export function Pulls() {
  const { t, since } = useWords();
  const { pulls } = useBoard().state;
  const address = useAddress();
  const colour = useColour();
  if (pulls.length === 0) return null;
  return (
    <section className="panel list" aria-labelledby="pulls-title">
      <h2 id="pulls-title">{t("ui.pulls", { count: pulls.length })}</h2>
      <ol>
        {pulls.map((p) => (
          <li key={refOf(p)} data-person={refOf(p)} style={colour(p.projectId)}>
            <Face projectId={p.projectId} />
            <div>
              <Tag task={{ projectId: p.projectId, number: p.pr.number }} />
              <Link href={pullAddress(address, refOf(p))} panel>
                {p.pr.title}
              </Link>
              <div className="muted">{[p.pr.isDraft && t("ui.draft"), t(`ci.${p.pr.ci}`), t(`review.${p.pr.review}`), p.author, since(p.updatedAt)].filter(Boolean).join(" · ")}</div>
              {p.pr.pack.separateReview && <div className="why">{t("ui.pull.careful")}</div>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function PullPanel() {
  const { t } = useWords();
  const { state } = useBoard();
  const address = useAddress();
  const ref = openPullRef(address);
  const found = state.pulls.find((p) => refOf(p).toLowerCase() === ref?.toLowerCase());
  return (
    <Dialog open={ref !== null} onClose={() => closePanel(address)} className="sheet" labelledBy="pull-title">
      <div className="sheet-top">
        {found ? <Tag task={{ projectId: found.projectId, number: found.pr.number }} /> : <span className="muted">{ref}</span>}
        <button type="button" className="act" onClick={() => closePanel(address)}>
          {t("ui.close")}
        </button>
      </div>
      <h2 id="pull-title">{found?.pr.title ?? t(state.updatedAt ? "ui.pull.missing" : state.refreshing ? "ui.loading" : "ui.no_data")}</h2>
      {found && (
        <>
          <p>{[found.pr.isDraft && t("ui.draft"), t(`ci.${found.pr.ci}`), t(`review.${found.pr.review}`), found.author].filter(Boolean).join(" · ")}</p>
          <a className="act strong" href={found.pr.url} target="_blank" rel="noreferrer">
            {t("ui.action.open_pr")}
          </a>
          <Pack pr={found.pr} task={null} />
        </>
      )}
    </Dialog>
  );
}
