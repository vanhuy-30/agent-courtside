import { useEffect, useState, type CSSProperties } from "react";
import type { Task } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useFaces } from "../faces.ts";
import { useWords } from "../i18n.ts";

export const COLOURS = 8;

/** Each project keeps one jersey colour, by its place in the config. */
export function useColour(): (projectId: string) => CSSProperties {
  const { state } = useBoard();
  return (projectId) => ({ "--c": `var(--team-${(Math.max(0, state.projects.findIndex((p) => p.id === projectId)) % COLOURS) + 1})` }) as CSSProperties;
}

export function useCode(): (projectId: string) => string {
  const { state } = useBoard();
  return (projectId) => state.projects.find((p) => p.id === projectId)?.code ?? "";
}

/** The person of a project, as in the street. Without 3D, its first letter. */
export function Face({ projectId }: { projectId: string | null }) {
  const { projects } = useBoard().state;
  const picture = useFaces().get(projects.findIndex((p) => p.id === projectId));
  const colour = useColour();
  const code = useCode();
  return (
    <span className="face" style={projectId ? colour(projectId) : undefined} aria-hidden="true">
      {picture ? <img src={picture} alt="" /> : (projectId && code(projectId).slice(0, 1)) || "?"}
    </span>
  );
}

export function Tag({ task }: { task: Pick<Task, "projectId" | "number"> }) {
  const colour = useColour();
  const code = useCode();
  return (
    <span className="tag" style={colour(task.projectId)}>
      {code(task.projectId)} #{task.number}
    </span>
  );
}

/** "P1 · cỡ S", plus how long a moving task has been where it is. */
export function useMeta(): (task: Task) => string {
  const { t, since } = useWords();
  return (task) => {
    const size = task.size ? t("ui.size", { size: task.size.toUpperCase() }) : t("ui.no_size");
    const parts = [task.priority.toUpperCase(), task.size === "l" ? t("ui.size_l") : size];
    if (task.status === "doing" || task.status === "blocked") parts.push(since(task.since));
    if (task.status === "done") return t("time.ago", { time: since(task.since) });
    if (task.status === "review" && task.pr) return pullRequestState(task, t);
    return parts.join(" · ");
  };
}

function pullRequestState(task: Task, t: (code: string, params?: Record<string, string | number>) => string): string {
  const pr = task.pr;
  if (!pr) return "";
  const parts: string[] = [];
  if (pr.review === "changes") parts.push(t("review.changes"));
  else if (task.zone === "rim") parts.push(t("ui.need.merge"));
  else if (task.zone === "paint") parts.push(t("ui.need.review"));
  if (task.zone !== "paint" && task.zone !== "rim") parts.push(t(`ci.${pr.ci}`));
  else if (pr.ci === "none") parts.push(t("ci.none"));
  if (pr.fouls > 0) parts.push(t("cli.fouls", { count: pr.fouls }));
  return parts.join(", ");
}

export function CopyButton({ text, label, className = "act" }: { text: string; label: string; className?: string }) {
  const { t } = useWords();
  const [copied, copy] = useCopy(text);
  return (
    <button type="button" className={className} onClick={copy}>
      <span aria-live="polite">{copied === null ? label : t(copied ? "ui.copied" : "ui.copy_failed")}</span>
    </button>
  );
}

function useCopy(text: string): [boolean | null, () => void] {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  return [copied, () => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))];
}

export function Command({ text }: { text: string }) {
  const { t } = useWords();
  return (
    <span className="command">
      <code>{text}</code>
      <CopyButton text={text} label={t("ui.copy")} />
    </span>
  );
}

/** The project of a session, or just its folder when the config does not know it. */
export function Place({ projectId, folder }: { projectId: string | null; folder: string }) {
  const colour = useColour();
  const code = useCode();
  return projectId ? (
    <span className="tag" style={colour(projectId)}>
      {code(projectId)}
    </span>
  ) : (
    <span className="tag other">{folder}</span>
  );
}
