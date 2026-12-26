import type { Task } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { Link, taskAddress, useAddress } from "../router.tsx";
import { Tag, useColour, useMeta } from "./parts.tsx";

export function Bench() {
  const { t, message } = useWords();
  const { bench, tasks, next } = useBoard().state;
  const address = useAddress();
  const colour = useColour();
  const meta = useMeta();
  const ready = bench.flatMap((ref) => tasks.find((x) => x.ref === ref) ?? []);
  const suggested = (task: Task): boolean => next.run.some((r) => r.ref === task.ref);
  return (
    <section className="panel list bench" aria-labelledby="bench-title">
      <h2 id="bench-title">{t("ui.bench")}</h2>
      {ready.length === 0 && <p className="muted">{t("ui.bench_none")}</p>}
      {next.hold && <p className="muted">{message(next.hold)}</p>}
      <ol>
        {ready.map((task) => (
          <li key={task.ref} style={colour(task.projectId)}>
            <Tag task={task} />
            <Link href={taskAddress(address, task.ref)} panel>
              {task.title}
            </Link>
            <div className="muted">{meta(task)}</div>
            {suggested(task) && <div className="go">{t("ui.suggested")}</div>}
          </li>
        ))}
      </ol>
    </section>
  );
}
