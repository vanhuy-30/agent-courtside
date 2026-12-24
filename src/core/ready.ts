import { isTrusted } from "./labels.ts";
import { dependencyRefs } from "./refs.ts";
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
    .map((l) => l.replace(/^\s*[-*+]\s+/, "").trim())
    .filter((l) => l !== "" && !/^(`{3,}|~{3,})/.test(l));

/** Paths under "Files in scope". A bullet may add a remark after a backticked path. */
export function filesInScope(body: string): string[] {
  return bullets(parseSections(body)["Files in scope"]).flatMap((line) => {
    const quoted = [...line.matchAll(/`([^`]+)`/g)].map((m) => (m[1] as string).trim());
    return quoted.length ? quoted : [line];
  });
}

export function dependsOn(body: string, ownRepo: string): string[] {
  const refs = bullets(parseSections(body)["Depends on"]).flatMap((line) => dependencyRefs(line, ownRepo));
  return [...new Set(refs)];
}

export function checkBody(body: string): Message[] {
  const sections = parseSections(body);
  return REQUIRED.flatMap((name): Message[] => {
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
    ...checkBody(task.body),
    ...checkSize(task.size),
    ...(isTrusted(task.authorAssociation) ? [] : [{ code: "ready.untrusted_author" }]),
  ];
}
