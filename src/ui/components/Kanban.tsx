import { useEffect, useRef, useState } from "react";
import { MOVABLE, type Movable } from "../../core/api.ts";
import type { Task, TaskStatus, Zone } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { Link, navigate, taskAddress, useAddress, withQuery } from "../router.tsx";
import { Dialog } from "./Dialog.tsx";
import { Menu } from "./Menu.tsx";
import { FailureNotice } from "./Notices.tsx";
import { Tag, useMeta } from "./parts.tsx";
import { Reason } from "./Reason.tsx";

const COLUMNS: readonly TaskStatus[] = ["backlog", "ready", "doing", "review", "blocked", "done"];
const ZONES: readonly Zone[] = ["perimeter", "mid", "paint", "rim"];
const PRIORITIES = ["p0", "p1", "p2"] as const;
const WEEK_MS = 7 * 86_400_000;
const isMovable = (status: TaskStatus): status is Movable => (MOVABLE as readonly string[]).includes(status);

export function Kanban() {
  const { t } = useWords();
  const board = useBoard();
  const address = useAddress();
  const [dragged, setDragged] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<Task | null>(null);
  const project = address.searchParams.get("project");
  const priority = address.searchParams.get("priority");

  const zone = address.searchParams.get("zone");
  const columns = useRef<HTMLDivElement>(null);
  /** The card to focus next. A moved card is a new element in another column. */
  const [moved, setMoved] = useState<{ ref: string } | null>(null);

  // On a narrow screen the column of the zone may be out of sight.
  useEffect(() => {
    if (zone) document.getElementById(`column-${zone === "perimeter" ? "doing" : "review"}`)?.scrollIntoView({ inline: "start", block: "nearest" });
  }, [zone]);
  useEffect(() => {
    if (moved) columns.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(moved.ref)}"] a`)?.focus();
  }, [moved]);

  const doneFrom = Date.parse(board.state.updatedAt ?? "") - WEEK_MS;
  const tasks = board.state.tasks
    .map(board.preview)
    .filter((x) => (!project || x.projectId === project) && (!priority || x.priority === priority) && (!zone || x.zone === zone))
    .filter((x) => x.status !== "done" || Date.parse(x.since) >= doneFrom);
  const order = new Map(board.state.bench.map((ref, i) => [ref, i]));
  const inColumn = (status: TaskStatus): Task[] =>
    tasks
      .filter((x) => x.status === status)
      .sort((a, b) => (status === "done" ? Date.parse(b.since) - Date.parse(a.since) : (order.get(a.ref) ?? 0) - (order.get(b.ref) ?? 0) || a.priority.localeCompare(b.priority) || Date.parse(a.createdAt) - Date.parse(b.createdAt)));

  // Blocked needs a reason, so it asks before anything is sent.
  const move = (task: Task, to: Movable): void => {
    if (task.status === to || board.locked) return;
    if (to === "blocked") setBlocking(task);
    else {
      const sent = board.move(task.ref, to);
      setMoved({ ref: task.ref });
      // A refused card jumps back, which again makes it a new element.
      void sent.then((ok) => !ok && setMoved({ ref: task.ref }));
    }
  };

  return (
    <>
      <h2 className="hidden">{t("ui.nav.board")}</h2>
      <Filter label={t("ui.filter.project")} name="project" selected={project} options={[["", t("ui.filter.all_projects")], ...board.state.projects.map((p): [string, string] => [p.id, p.name])]} />
      <Filter label={t("ui.filter.priority")} name="priority" selected={priority} options={[["", t("ui.filter.all_priorities")], ...PRIORITIES.map((p): [string, string] => [p, p.toUpperCase()])]} />
      {zone && <Filter label={t("ui.filter.zone")} name="zone" selected={zone} options={[["", t("ui.filter.all_zones")], ...ZONES.map((z): [string, string] => [z, t(`ui.zone.${z}`)])]} />}
      <div className="board" ref={columns}>
        {COLUMNS.map((status) => {
          const list = inColumn(status);
          const target = isMovable(status) ? status : null;
          const source = tasks.find((x) => x.ref === dragged);
          const accepts = target !== null && source !== undefined && source.status !== status;
          return (
            <section
              key={status}
              id={`column-${status}`}
              className={accepts ? "col accepts" : "col"}
              aria-labelledby={`column-title-${status}`}
              onDragOver={(event) => {
                if (accepts) event.preventDefault();
              }}
              onDrop={(event) => {
                if (!accepts) return;
                event.preventDefault();
                move(source, target);
                setDragged(null);
              }}
            >
              <h3 id={`column-title-${status}`}>
                {t(`status.${status}`)} <span className="muted">{list.length}</span>
              </h3>
              {status === "done" && <p className="muted note">{t("ui.done_note")}</p>}
              {list.length === 0 && <p className="muted">{t("ui.no_tasks")}</p>}
              <ul>
                {list.map((task) => (
                  <Card key={task.ref} task={task} href={taskAddress(address, task.ref)} move={(to) => move(task, to)} drag={setDragged} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <Dialog open={blocking !== null} onClose={() => setBlocking(null)} className="small-dialog" labelledBy="block-title">
        {blocking && (
          <>
            <h2 id="block-title">{t("ui.block.title", { ref: blocking.ref })}</h2>
            {board.failures.filter((f) => f.ref === blocking.ref).map((f) => <FailureNotice key={f.ref} failure={f} dismiss={board.dismiss} />)}
            <Reason
              label={t("ui.block.label")}
              button={t("ui.block.send")}
              disabled={board.locked}
              cancel={() => setBlocking(null)}
              send={async (text) => {
                const sent = await board.move(blocking.ref, "blocked", text);
                if (sent) {
                  setBlocking(null);
                  setMoved({ ref: blocking.ref });
                }
                return sent;
              }}
            />
          </>
        )}
      </Dialog>
    </>
  );
}

function Card({ task, href, move, drag }: { task: Task; href: string; move: (to: Movable) => void; drag: (ref: string | null) => void }) {
  const { t, message } = useWords();
  const board = useBoard();
  const meta = useMeta();
  const pending = board.pending.has(task.ref);
  const movable = isMovable(task.status);
  return (
    <li
      className={pending ? "card panel pending" : "card panel"}
      data-card={task.ref}
      draggable={movable && !board.locked && !pending}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", task.ref);
        drag(task.ref);
      }}
      onDragEnd={() => drag(null)}
    >
      <div className="card-top">
        <Tag task={task} />
        {movable && (
          <Menu
            label={t("ui.move_task", { ref: task.ref })}
            disabled={board.locked || pending}
            items={MOVABLE.filter((s) => s !== task.status).map((s) => ({ label: t("ui.move_to", { status: `status.${s}` }), run: () => move(s) }))}
          />
        )}
      </div>
      <Link href={href} panel draggable={false}>
        {task.title}
      </Link>
      <span className="muted">{pending ? t("ui.saving") : meta(task)}</span>
      {task.status === "blocked" && task.blockedReason && <span className="quote">{task.blockedReason}</span>}
      {task.warnings.map((w) => (
        <span key={w.code} className="warning">
          {message(w)}
        </span>
      ))}
    </li>
  );
}

function Filter({ label, name, selected, options }: { label: string; name: string; selected: string | null; options: [string, string][] }) {
  const address = useAddress();
  return (
    <div className="filters" role="group" aria-label={label}>
      {options.map(([value, text]) => (
        <button key={value} type="button" aria-pressed={(selected ?? "") === value} onClick={() => navigate(withQuery(address, { [name]: value || null }), { replace: true })}>
          {text}
        </button>
      ))}
    </div>
  );
}
