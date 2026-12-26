import { useId, type ReactNode } from "react";
import { reviewSheet, tryCommand } from "../../core/sheet.ts";
import type { PrInfo, Task } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { draftAddress, Link, useAddress } from "../router.tsx";
import { Markdown } from "./Markdown.tsx";
import { Command, CopyButton } from "./parts.tsx";

const FILES_SHOWN = 8;

/** Helps to decide how carefully to read a pull request, and where to begin. */
export function Pack({ pr, task }: { pr: PrInfo; task: Task | null }) {
  const { t } = useWords();
  const id = useId();
  const address = useAddress();
  const { canLaunch } = useBoard().state;
  const { pack } = pr;
  return (
    <section className="pack" aria-labelledby={id}>
      <h3 id={id}>{t("ui.pack")}</h3>
      <p className={pack.separateReview ? "warning" : "go"}>{t(pack.separateReview ? "pack.separate" : "pack.self")}</p>
      <dl className="facts">
        <Row name={t("ui.pack.size")}>{t("pack.size", { files: pack.files, additions: pack.additions, deletions: pack.deletions })}</Row>
        {pack.risks.map((r) => (
          <Row key={r.group} name={t(`pack.risk.${r.group}`)}>
            <Files paths={r.files} />
          </Row>
        ))}
        {pack.outOfScope !== null && pack.outOfScope.length > 0 && (
          <Row name={t("pack.out_of_scope")}>
            <Files paths={pack.outOfScope} />
          </Row>
        )}
        <Row name={t("pack.tests")}>{t(pack.tests.missing ? "pack.tests.missing" : pack.tests.changed > 0 ? "pack.tests.changed" : "pack.tests.none", { count: pack.tests.changed })}</Row>
        {pack.tests.removed.length > 0 && (
          <Row name={t("pack.tests.removed")}>
            <Files paths={pack.tests.removed} />
          </Row>
        )}
        {pack.commands.map((c) => (
          <Row key={c.text} name={<code>{c.text}</code>}>
            {t(c.mentioned ? "pack.mentioned" : "pack.not_mentioned")}
          </Row>
        ))}
      </dl>
      {pack.unlisted > 0 && <p>{t("pack.unlisted", { count: pack.unlisted })}</p>}
      {pack.doneWhen.length > 0 && (
        <>
          <h4>{t("pack.done_when")}</h4>
          <ul>{pack.doneWhen.map((d, i) => <li key={i}>{d}</li>)}</ul>
        </>
      )}
      <h4>{t("pack.try")}</h4>
      <Command text={tryCommand(pr)} />
      <details>
        <summary>{t("pack.summary")}</summary>
        {pack.summary ? <Markdown text={pack.summary} /> : <p>{t("pack.no_summary")}</p>}
      </details>
      <div className="row">
        {canLaunch && (
          <Link className="act" href={draftAddress(address, { kind: "pull", ref: `${pr.repo}#${pr.number}` })} panel>
            {t("ui.draft.make_review")}
          </Link>
        )}
        <CopyButton text={reviewSheet(pr, task)} label={t("ui.pack.copy")} />
      </div>
      <p className="muted note">{t("pack.hint")}</p>
    </section>
  );
}

const Row = ({ name, children }: { name: ReactNode; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

function Files({ paths }: { paths: string[] }) {
  const { t } = useWords();
  return (
    <>
      {paths.slice(0, FILES_SHOWN).map((p) => (
        <span key={p} className="path">
          {p}
        </span>
      ))}
      {paths.length > FILES_SHOWN && <span className="muted">{t("ui.pack.more", { count: paths.length - FILES_SHOWN })}</span>}
    </>
  );
}
