import { isTrusted } from "./labels.ts";
import { dependencyRefs, type ProjectNames } from "./refs.ts";
import type { Message, Size } from "./types.ts";

export const SECTIONS = ["Goal", "Files in scope", "Out of scope", "Done when", "Verify with", "Depends on"] as const;
export type SectionName = (typeof SECTIONS)[number];
const REQUIRED: readonly SectionName[] = ["Goal", "Files in scope", "Done when", "Verify with"];

/** Splits an issue body by its `## ` headings. Headings inside code fences are ignored. */
export function parseSections(body: string): Partial<Record<SectionName, string>> {
  const sections: Partial<Record<SectionName, string[]>> = {};
  let current: SectionName | null = null;
  let fence: string | null = null;
  for (const line of body.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && !fence) fence = mark;
    else if (mark && fence && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
    const heading = fence || mark ? null : /^ {0,3}##\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const name = (heading[1] as string).toLowerCase();
      current = SECTIONS.find((s) => s.toLowerCase() === name) ?? null;
      if (current) sections[current] ??= [];
    } else if (current) sections[current]?.push(line);
  }
  return Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.join("\n").trim()]));
}

/** Text left after bullets, empty checkboxes and code marks are removed. */
const contentOf = (text: string): string =>
  text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*+]|\d+\.)(?:\s+|$)/, "").replace(/^\[[ xX]?\]\s*/, "").replace(/[`~]/g, "").trim())
    .join("")
    .trim();

const bullets = (text: string | undefined): string[] =>
  (text ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").replace(/^\[[ xX]\]\s+/, "").trim())
    .filter((l) => l !== "" && !/^(`{3,}|~{3,})/.test(l));

export const doneWhen = (body: string): string[] => bullets(parseSections(body)["Done when"]);

/** Commands and steps under "Verify with", without their code marks. */
export const verifyWith = (body: string): string[] => bullets(parseSections(body)["Verify with"]).map((l) => /^`([^`]+)`$/.exec(l)?.[1]?.trim() ?? l);

/**
 * Paths under "Files in scope". A bullet that starts with a backticked path may add a remark.
 * Any other sentence stays whole, and `next` treats it as "might touch anything".
 */
export function filesInScope(body: string): string[] {
  return bullets(parseSections(body)["Files in scope"]).flatMap((line) => {
    if (line.startsWith("`")) return [...line.matchAll(/`([^`]+)`/g)].map((m) => (m[1] as string).trim());
    // Commas inside braces belong to the pattern.
    return line.split(/,(?![^{]*\})/).map((p) => p.trim()).filter(Boolean);
  });
}

const NOTHING = /^(?:none|nothing|no|n\/a|không(?: có)?|-)\.?$/i;

/** A line that names no issue is kept as text, so it holds the task back instead of being ignored. */
export function dependsOn(body: string, ownRepo: string, projects: ProjectNames): string[] {
  const refs = bullets(parseSections(body)["Depends on"])
    .filter((line) => !NOTHING.test(line))
    .flatMap((line) => {
      const found = dependencyRefs(line, ownRepo, projects);
      return found.length ? found : [line];
    });
  return [...new Set(refs)];
}

/** Sections that the text does not fill in. */
export const missingSections = (body: string): SectionName[] => {
  const sections = parseSections(body);
  return REQUIRED.filter((name) => contentOf(sections[name] ?? "") === "" && !(name === "Goal" && isPlain(body)));
};

/** Just a description, without any of the headings. */
const isPlain = (body: string): boolean => Object.keys(parseSections(body)).length === 0 && contentOf(body.replace(/<!--[\s\S]*?-->/g, "")) !== "";

/** A small task only has to say what it is for. The person approves the rest before a session starts. */
export function checkBody(body: string, size: Size | null = null): Message[] {
  const sections = parseSections(body);
  if (size === "s" && isPlain(body)) return [];
  return (size === "s" ? (["Goal"] as const) : REQUIRED).flatMap((name): Message[] => {
    const text = sections[name];
    if (text === undefined) return [{ code: "ready.missing_section", params: { section: name } }];
    return contentOf(text) === "" ? [{ code: "ready.empty_section", params: { section: name } }] : [];
  });
}

export function checkSize(size: Size | null): Message[] {
  if (size === null) return [{ code: "ready.no_size" }];
  return size === "l" ? [{ code: "ready.too_large" }] : [];
}

export function checkReady(task: { body: string; size: Size | null; authorAssociation: string }): Message[] {
  return [
    ...checkBody(task.body, task.size),
    ...checkSize(task.size),
    ...(isTrusted(task.authorAssociation) ? [] : [{ code: "ready.untrusted_author" }]),
  ];
}
