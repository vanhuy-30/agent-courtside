import type { Config } from "./types.ts";

export interface Ref {
  repo: string;
  number: number;
}

export const refKey = (repo: string, number: number): string => `${repo.toLowerCase()}#${number}`;

const REPO_REF = /^([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/[A-Za-z0-9._-]+)#([1-9]\d*)$/;
const PROJECT_REF = /^([a-z0-9][a-z0-9-]*)#([1-9]\d*)$/;

/** Parses `owner/repo#12` or `project-id#12`. Returns null when neither fits. */
export function parseRef(text: string, config: Pick<Config, "projects">): Ref | null {
  const byRepo = REPO_REF.exec(text);
  if (byRepo) return { repo: byRepo[1] as string, number: Number(byRepo[2]) };
  const byProject = PROJECT_REF.exec(text);
  const project = byProject && config.projects.find((p) => p.id === byProject[1]);
  return project ? { repo: project.repo, number: Number(byProject[2]) } : null;
}

/** GitHub treats repository names as case-insensitive. */
export const sameRepo = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export type ProjectNames = readonly { id: string; repo: string }[];

/** Is this `owner/repo#12`? A dependency may also be text that names no issue. */
export const isRepoRef = (text: string): boolean => REPO_REF.test(text);

/** Reads `#12`, `owner/repo#12`, `project-id#12` and issue links out of a "Depends on" line. */
export function dependencyRefs(line: string, ownRepo: string, projects: ProjectNames): string[] {
  const found: string[] = [];
  const pattern =
    /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)|([A-Za-z0-9-]+\/[\w.-]+)#(\d+)|(?<![\w./-])([a-z0-9][a-z0-9-]*)#(\d+)|(?<![\w/])#(\d+)/g;
  for (const m of line.matchAll(pattern)) {
    // An unknown project id stays as it is, and then counts as unreadable.
    const repo = m[1] ?? m[3] ?? (m[5] === undefined ? ownRepo : (projects.find((p) => p.id === m[5])?.repo ?? m[5]));
    found.push(`${repo}#${Number(m[2] ?? m[4] ?? m[6] ?? m[7])}`);
  }
  return found;
}
