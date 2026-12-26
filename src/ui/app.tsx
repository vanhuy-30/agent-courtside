import { useEffect, useMemo } from "react";
import type { BoardState } from "../core/api.ts";
import { DraftPanel } from "./components/Draft.tsx";
import { Home } from "./components/Home.tsx";
import { Kanban } from "./components/Kanban.tsx";
import { NoTasks, Notices, Setup } from "./components/Notices.tsx";
import { PullPanel } from "./components/Pulls.tsx";
import { Season } from "./components/Season.tsx";
import { Sessions } from "./components/Sessions.tsx";
import { Sources } from "./components/Sources.tsx";
import { TaskPanel } from "./components/TaskPanel.tsx";
import { BoardProvider } from "./context.ts";
import { preferredLanguage, useWords, wordsFor, WordsProvider } from "./i18n.ts";
import { useNotifications } from "./notify.ts";
import { Link, useAddress } from "./router.tsx";
import { useStore, type Store } from "./store.ts";

const PAGES = [
  { path: "/", name: "ui.nav.court" },
  { path: "/board", name: "ui.nav.board" },
  { path: "/projects", name: "ui.nav.season" },
] as const;

export function App() {
  const store = useStore();
  const { state } = store;
  const language = state?.language ?? preferredLanguage();
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const words = useMemo(() => wordsFor(language), [language]);
  return (
    <WordsProvider value={words}>
      <div className="wrap">
        {state?.kind === "board" ? <Main store={store} state={state} /> : <Start store={store} />}
      </div>
    </WordsProvider>
  );
}

function Start({ store }: { store: Store }) {
  const { t } = useWords();
  return (
    <>
      <header>
        <h1>Courtside</h1>
      </header>
      {store.state?.kind === "setup" ? <Setup state={store.state} /> : <main role="status">{t(store.gone ? "error.server_gone" : "ui.loading")}</main>}
    </>
  );
}

function Main({ store, state }: { store: Store; state: BoardState }) {
  const words = useWords();
  const { t } = words;
  const notifications = useNotifications(state, words);
  const { pathname } = useAddress();
  const page = PAGES.find((p) => p.path === pathname) ?? PAGES[0];
  useEffect(() => {
    document.title = `${t(page.name)} · Courtside`;
  }, [page, t]);

  // Numbers without any data would say "nothing needs you", which nobody knows yet.
  const noData = state.updatedAt === null;
  const empty = !noData && state.tasks.length === 0 && state.repoProblems.length === 0 && state.problem === null;
  return (
    <BoardProvider value={{ ...store, state, locked: store.gone || state.problem !== null }}>
      <header>
        <h1>Courtside</h1>
        <nav aria-label={t("ui.nav.label")}>
          {PAGES.map((p) => (
            <Link key={p.path} href={p.path} aria-current={p === page ? "page" : undefined}>
              {t(p.name)}
            </Link>
          ))}
        </nav>
        <Sync store={store} state={state} />
      </header>
      <Notices />
      <main>
        {noData ? (
          <>
            <p role="status">{t(state.refreshing ? "ui.loading" : "ui.no_data")}</p>
            {/* Sessions come from this machine, so they are known even when GitHub is not. */}
            {state.sessions.length > 0 && <Sessions notifications={notifications} />}
            <Sources />
          </>
        ) : page.path === "/board" ? (
          empty ? <NoTasks /> : <Kanban />
        ) : page.path === "/projects" ? (
          <Season />
        ) : (
          <Home notifications={notifications} empty={empty} />
        )}
      </main>
      <TaskPanel />
      <PullPanel />
      <DraftPanel />
    </BoardProvider>
  );
}

function Sync({ store, state }: { store: Store; state: BoardState }) {
  const { t, message, sinceExact } = useWords();
  return (
    <div className="sync">
      {state.updatedAt && !store.gone && (
        <span>
          {t("ui.updated", { time: sinceExact(state.updatedAt) })}
          {state.refreshSeconds > 60 && ` · ${t("ui.slow", { minutes: state.refreshSeconds / 60 })}`}
        </span>
      )}
      {state.agentsProblem && <span>{message(state.agentsProblem)}</span>}
      <button type="button" className="act" disabled={state.refreshing || store.gone} onClick={() => void store.refresh()}>
        {t(state.refreshing ? "ui.refreshing" : "ui.refresh")}
      </button>
    </div>
  );
}
