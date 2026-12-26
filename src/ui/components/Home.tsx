import { useEffect, useRef, useState } from "react";
import type { Person } from "../../core/street.ts";
import { useBoard } from "../context.ts";
import { FacesProvider } from "../faces.ts";
import { useWords } from "../i18n.ts";
import { useNews } from "../news.ts";
import type { Notifications } from "../notify.ts";
import { useStreetMode } from "../street/mode.ts";
import { Bench } from "./Bench.tsx";
import { Needs } from "./Needs.tsx";
import { NoTasks } from "./Notices.tsx";
import { Pulls } from "./Pulls.tsx";
import { Scoreboard } from "./Scoreboard.tsx";
import { Sessions } from "./Sessions.tsx";
import { Sources } from "./Sources.tsx";
import { StreetView } from "./StreetView.tsx";
import { Work } from "./Work.tsx";

const NO_FACES: ReadonlyMap<number, string> = new Map();
const lineOf = (target: EventTarget): string | null => (target instanceof Element ? target.closest<HTMLElement>("[data-person]")?.dataset["person"] ?? null : null);

export function Home({ notifications, empty }: { notifications: Notifications; empty: boolean }) {
  const { t } = useWords();
  const [mode, setMode] = useStreetMode();
  const [faces, setFaces] = useState(NO_FACES);
  const [lit, setLit] = useState<string | null>(null);
  const [pointed, setPointed] = useState<Person | null>(null);
  const lists = useRef<HTMLDivElement>(null);

  // The street and the lists point at each other.
  useEffect(() => {
    const ids = pointed ? [pointed.id, pointed.session, pointed.task, pointed.pull] : [];
    for (const line of lists.current?.querySelectorAll<HTMLElement>("[data-person]") ?? []) line.toggleAttribute("data-lit", ids.includes(line.dataset["person"] ?? ""));
  }, [pointed]);

  return (
    <FacesProvider value={faces}>
      <h2 className="hidden">{t("ui.nav.court")}</h2>
      {mode !== "hidden" && <StreetView mode={mode} setMode={setMode} lit={lit} onPoint={setPointed} onFaces={setFaces} />}
      <Radio hidden={mode === "hidden"} show={() => setMode("moving")} />
      <Scoreboard />
      <div className="columns" ref={lists} onPointerOver={(e) => setLit(lineOf(e.target))} onPointerLeave={() => setLit(null)} onFocus={(e) => setLit(lineOf(e.target))} onBlur={() => setLit(null)}>
        <Needs />
        <div>
          <Sessions notifications={notifications} />
          {!empty && <Work />}
        </div>
        <div>
          {empty ? <NoTasks /> : <Bench />}
          <Pulls />
          <Sources />
        </div>
      </div>
    </FacesProvider>
  );
}

/** One line about now, and what happened since the page was opened. */
function Radio({ hidden, show }: { hidden: boolean; show: () => void }) {
  const { t, message, clock } = useWords();
  const { state } = useBoard();
  const news = useNews(state);
  const latest = news[0];
  const busy = state.sessions.filter((s) => s.status === "busy").length;
  return (
    <section className="radio" aria-label={t("news.title")}>
      <p role="status">{latest ? message(latest) : [state.needs.length ? t("news.needs", { count: state.needs.length }) : t("news.no_needs"), t("news.busy", { count: busy })].join(", ")}</p>
      {news.length > 0 && (
        <details>
          <summary>{t("news.log")}</summary>
          <ol>
            {news.map((n) => (
              <li key={n.id}>
                <time dateTime={n.at}>{clock(n.at)}</time> {message(n)}
              </li>
            ))}
          </ol>
        </details>
      )}
      {hidden && (
        <button type="button" onClick={show}>
          {t("street.show")}
        </button>
      )}
    </section>
  );
}
