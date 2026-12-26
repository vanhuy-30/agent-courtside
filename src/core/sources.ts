/** Reads what a connector prints. The text comes from another tool, so nothing in it is trusted. */
import type { Project, Source, SourceTask } from "./types.ts";

const ID_LIMIT = 100;
const TITLE_LIMIT = 300;
const BODY_LIMIT = 50_000;

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const cut = (text: string, limit: number): string => (text.length > limit ? `${text.slice(0, limit)}…` : text);
const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

/** Throws when the answer is no list at all. Single entries that make no sense are only counted. */
export function parseSourceTasks(answer: unknown, source: Pick<Source, "id" | "project">, projects: readonly Pick<Project, "id">[]): { tasks: SourceTask[]; skipped: number } {
  const list = isFields(answer) ? answer["tasks"] : answer;
  if (!Array.isArray(list)) throw new Error("not a list");
  const seen = new Set<string>();
  const tasks: SourceTask[] = [];
  let skipped = 0;
  for (const entry of list as unknown[]) {
    const fields = isFields(entry) ? entry : {};
    const id = textOf(fields["id"]);
    const title = textOf(fields["title"]).replace(/\s+/g, " ");
    if (id === "" || id.length > ID_LIMIT || title === "" || seen.has(id)) {
      skipped += 1;
      continue;
    }
    seen.add(id);
    if (fields["done"] === true) continue;
    const project = fields["project"] ?? source.project;
    const url = textOf(fields["url"]);
    tasks.push({
      sourceId: source.id,
      id,
      title: cut(title, TITLE_LIMIT),
      body: cut(textOf(fields["body"]), BODY_LIMIT),
      status: cut(textOf(fields["status"]), ID_LIMIT) || null,
      url: /^https?:\/\//i.test(url) ? url : null,
      projectId: projects.find((p) => p.id === project)?.id ?? null,
    });
  }
  return { tasks, skipped };
}
