/** Prepares a session: what it gets to read, and with which model. Nothing runs before a person approves. */
import type { Effort, Kind, Model, Score } from "./history.ts";
import { risksOf } from "./pack.ts";
import { missingSections, type SectionName } from "./ready.ts";
import { PROPOSALS, reviewSheet } from "./sheet.ts";
import type { Message, PrInfo, Project, RiskGroup, Size, SourceTask, Task } from "./types.ts";

export type WorkSource = { kind: "task"; ref: string } | { kind: "pull"; ref: string } | { kind: "source"; sourceId: string; id: string } | { kind: "goal" };

/** Something to do, wherever it came from. */
export interface Work {
  source: WorkSource;
  projectId: string | null;
  /** Short name of the task, such as `#42`. */
  label: string;
  title: string;
  body: string;
  url: string | null;
  size: Size | null;
  files: string[];
  pull: PrInfo | null;
}

export type TestScope = "none" | "related" | "suite" | "risky" | "review";

export interface Draft {
  kind: Kind;
  size: "s" | "m";
  risks: RiskGroup[];
  model: Model;
  effort: Effort;
  /** Why this model and effort. The last one decided. */
  why: Message[];
  tests: TestScope;
  /** Sections the task leaves out. The draft fills them in. */
  proposed: SectionName[];
  /** Will the result deserve a review by a second session? */
  review: boolean;
  name: string;
  prompt: string;
}

const LONG_REQUEST = 600;
const NAME_LIMIT = 80;

export const taskWork = (task: Task): Work => ({ source: { kind: "task", ref: task.ref }, projectId: task.projectId, label: `#${task.number}`, title: task.title, body: task.body, url: task.url, size: task.size, files: task.filesInScope, pull: null });

export const sourceWork = (task: SourceTask): Work => ({ source: { kind: "source", sourceId: task.sourceId, id: task.id }, projectId: task.projectId, label: task.id, title: task.title, body: task.body, url: task.url, size: null, files: [], pull: null });

export function goalWork(text: string, projectId: string | null): Work {
  const [first = "", ...rest] = text.trim().split("\n");
  return { source: { kind: "goal" }, projectId, label: "", title: first.trim(), body: rest.join("\n").trim(), url: null, size: null, files: [], pull: null };
}

/** `task` is the one that the pull request belongs to. */
export const pullWork = (pr: PrInfo, task: Task | null, projectId: string): Work => ({ source: { kind: "pull", ref: `${pr.repo}#${pr.number}` }, projectId, label: `PR ${pr.number}`, title: pr.title, body: task ? reviewSheet(pr, task) : reviewSheet(pr, null), url: pr.url, size: task?.size ?? null, files: [], pull: pr });

/** The same work always has the same key, which ties a session to it. */
export function keyOf(source: WorkSource): string | null {
  if (source.kind === "goal") return null;
  return source.kind === "source" ? `source:${source.sourceId}/${source.id}` : source.ref;
}

const DOCS = /\b(docs?|readme|documentation|changelog|typos?)\b|tài liệu|chính tả/i;
const FIX = /\b(fix|bug|crash|error|broken|regression)\b|lỗi|hỏng|sửa|(?<!chuẩn)\sbị\s/i;
const CHORE = /\b(chore|refactor|rename|clean ?up|bump|upgrade|format)\b|dọn|đổi tên|nâng cấp/i;

function kindOf(work: Work): Kind {
  if (work.pull) return "review";
  const title = work.title.normalize("NFC");
  return DOCS.test(title) ? "docs" : FIX.test(title) ? "fix" : CHORE.test(title) ? "chore" : "feature";
}

const ENOUGH = 5;
const WEAK = 0.6;
const GOOD = 0.8;

function choose(kind: Kind, size: "s" | "m", risky: boolean, history: readonly Score[]): Pick<Draft, "model" | "effort" | "why"> {
  if (kind === "review") return { model: "opus", effort: "high", why: [{ code: "draft.why.review" }] };
  const usual: { model: Model; effort: Effort; why: string } = risky
    ? { model: "opus", effort: "high", why: "risk" }
    : size === "m"
      ? { model: "opus", effort: "medium", why: "medium" }
      : kind === "docs" || kind === "chore"
        ? { model: "sonnet", effort: "low", why: "light" }
        : { model: "sonnet", effort: "medium", why: "small" };
  const why: Message[] = [{ code: `draft.why.${usual.why}` }];
  const resultOf = (model: Model): Score | undefined => history.find((s) => s.size === size && s.risky === risky && s.model === model && s.done > 0);
  const say = (code: string, s: Score): Message => ({ code: `draft.why.${code}`, params: { model: s.model, clean: s.clean, done: s.done } });

  const own = resultOf(usual.model);
  const cheaper = usual.model === "opus" && !risky ? resultOf("sonnet") : undefined;
  if (own && own.done >= ENOUGH && own.clean / own.done < WEAK) {
    const next = usual.model === "sonnet" ? { model: "opus" as const, effort: "medium" as const } : { model: usual.model, effort: "high" as const };
    return { ...next, why: [...why, say("history_weak", own)] };
  }
  if (cheaper && cheaper.done >= ENOUGH && cheaper.clean / cheaper.done >= GOOD) return { model: "sonnet", effort: "medium", why: [...why, say("history_good", cheaper)] };
  return { model: usual.model, effort: usual.effort, why: own ? [...why, say("history", own)] : why };
}

const TESTS: Record<Exclude<TestScope, "review">, string> = {
  none: "No tests are needed for text. Check links and commands that you change.",
  related: "Add or change the tests that prove this change, and run the tests around it.",
  suite: "Add tests for the new behaviour, then run the whole unit test suite once at the end.",
  risky: "This touches something sensitive. Test the ways it can go wrong as well as the normal way, then run the whole unit test suite.",
};

// eslint-disable-next-line no-control-regex
const oneLine = (text: string): string => text.replace(/\u001b\[[0-9;]*m/g, "").replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();

function promptOf(work: Work, tests: Exclude<TestScope, "review">, proposed: readonly SectionName[]): string {
  const isTask = work.source.kind === "task";
  const title = oneLine(work.title);
  const rules = isTask
    ? "Follow `.courtside/rules/worker.md`. Courtside has moved this task: it is already in Doing."
    : "If the repository has `.courtside/rules/worker.md`, follow it. There is no GitHub issue for this work, so skip what it says about `<ref>`.";
  const parts = [
    // Starts with a word, because Claude Code takes "/" and "!" at the beginning for commands.
    [isTask ? `${(work.source as { ref: string }).ref}: ${title}` : `Task: ${title}`, work.url].filter(Boolean).join("\n"),
    [rules, "Do all of it in this one session: plan, code, then tests.", `Tests: ${TESTS[tests]}`, "Finish with a pull request that is ready for review and contains only this change. Never merge."].join("\n"),
    proposed.length > 0 ? ["The task leaves some things open. The person approved these proposals:", ...proposed.map((s) => `- ${s}: ${PROPOSALS[s] ?? ""}`)].join("\n") : "",
    work.body.trim() ? `---\n\n${work.body.trim()}` : "",
  ];
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}

export function draftOf(work: Work, project: Pick<Project, "code">, history: readonly Score[]): Draft {
  const kind = kindOf(work);
  const size = work.size === "l" ? "m" : (work.size ?? (work.title.length + work.body.length > LONG_REQUEST ? "m" : "s"));
  const risks = work.pull ? work.pull.pack.risks.map((r) => r.group) : risksOf(work.title, work.files);
  const risky = risks.some((r) => r !== "dependencies");
  const name = work.pull ? `${project.code} review PR ${work.pull.number}` : `${project.code}${work.label.startsWith("#") ? "" : " "}${work.label ? `${work.label} ` : ""}${oneLine(work.title)}`;
  const tests: TestScope = work.pull ? "review" : risky ? "risky" : kind === "docs" ? "none" : size === "m" ? "suite" : "related";
  const proposed = work.pull ? [] : missingSections(work.body).filter((s) => s !== "Goal");
  return {
    kind,
    size,
    risks,
    ...choose(kind, size, risky, history),
    tests,
    proposed,
    review: !work.pull && risky,
    name: name.length > NAME_LIMIT ? `${name.slice(0, NAME_LIMIT - 1).trimEnd()}…` : name,
    prompt: tests === "review" ? work.body : promptOf(work, tests, proposed),
  };
}
