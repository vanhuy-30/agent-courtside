import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Node, type YAMLMap } from "yaml";
import { AI_PLANS, autoLimits, type AutoLimit, type Machine } from "./limits.ts";
import type { AiPlan, Config, Limits, Message, Project, Source } from "./types.ts";

export interface ConfigProblem extends Message {
  line: number;
  field: string;
}

export type ConfigResult = { ok: true; config: Config } | { ok: false; problems: ConfigProblem[] };

const LIMITS: Record<keyof Limits, [min: number, max: number]> = {
  active_projects: [1, 100],
  running_tasks: [1, 5],
  review_queue: [1, 100],
  heavy_jobs: [1, 16],
  min_free_memory_percent: [0, 100],
  fouls_before_stop: [1, 20],
  stale_hours: [1, 10_000],
};
const AUTO: ReadonlySet<string> = new Set<AutoLimit>(["running_tasks", "heavy_jobs", "min_free_memory_percent"]);
export const STACKS = ["flutter", "web", "backend", "other"] as const;

/** Validates the config text. Wrong or missing values are reported, never replaced. `auto` follows the machine. */
export function parseConfig(text: string, machine: Machine): ConfigResult {
  const lines = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lines, uniqueKeys: true });
  const problems: ConfigProblem[] = [];
  const lineOf = (node: Node | null | undefined): number => (node?.range ? lines.linePos(node.range[0]).line : 1);
  const report = (code: string, field: string, line: number, params: Message["params"] = {}): undefined => {
    problems.push({ code: `config.${code}`, field, line, params: { ...params, field } });
    return undefined;
  };

  if (doc.errors.length > 0) {
    for (const e of doc.errors) report("syntax", "-", e.linePos?.[0].line ?? 1, { detail: e.message.split("\n")[0] ?? "" });
    return { ok: false, problems };
  }
  const root = doc.contents;
  if (!isMap(root)) {
    report("not_a_map", "-", 1);
    return { ok: false, problems };
  }

  const prefix = (path: string, key: string): string => (path ? `${path}.${key}` : key);
  const child = (map: YAMLMap, key: string): { value: Node | null; line: number } | null => {
    const pair = map.items.find((p) => isScalar(p.key) && String(p.key.value) === key);
    if (!pair) return null;
    const value = (pair.value ?? null) as Node | null;
    return { value, line: lineOf(value?.range ? value : (pair.key as Node)) };
  };
  const checkKeys = (map: YAMLMap, path: string, allowed: readonly string[]): void => {
    for (const pair of map.items) {
      const key = isScalar(pair.key) ? String(pair.key.value) : "?";
      if (!allowed.includes(key)) report("unknown_field", prefix(path, key), lineOf(pair.key as Node));
    }
  };
  const read = <T,>(map: YAMLMap, path: string, key: string, expected: string, accept: (v: unknown) => v is T): T | undefined => {
    const found = child(map, key);
    const field = prefix(path, key);
    if (!found) return report("missing", field, lineOf(map));
    const value: unknown = isScalar(found.value) ? found.value.value : undefined;
    return accept(value) ? value : report("invalid", field, found.line, { expected });
  };
  const oneOf = <T extends string>(options: readonly T[]) => (v: unknown): v is T => options.includes(v as T);
  const integer = (min: number, max: number) => (v: unknown): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  const matching = (re: RegExp) => (v: unknown): v is string => typeof v === "string" && re.test(v);
  const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";

  checkKeys(root, "", ["language", "ai_plan", "limits", "projects", "ao", "sessions", "sources"]);
  const language = read(root, "", "language", "vi | en", oneOf(["vi", "en"] as const));

  const readPlan = (): AiPlan | undefined => read(root, "", "ai_plan", AI_PLANS.join(" | "), oneOf(AI_PLANS));
  const plan = child(root, "ai_plan") ? readPlan() : undefined;

  const limits: Partial<Limits> = {};
  const limitsNode = child(root, "limits");
  if (!limitsNode) report("missing", "limits", 1);
  else if (!isMap(limitsNode.value)) report("invalid", "limits", limitsNode.line, { expected: "map" });
  else {
    checkKeys(limitsNode.value, "limits", Object.keys(LIMITS));
    for (const [key, [min, max]] of Object.entries(LIMITS) as [keyof Limits, [number, number]][]) {
      const isLimit = integer(min, max);
      const canBeAuto = AUTO.has(key);
      const value = read(limitsNode.value, "limits", key, `${min}–${max}${canBeAuto ? " | auto" : ""}`, (v): v is number | "auto" => isLimit(v) || (canBeAuto && v === "auto"));
      if (value === "auto") {
        // Only the number of tasks depends on the plan, so only then does it have to be there.
        if (key === "running_tasks" && !child(root, "ai_plan")) readPlan();
        limits[key] = autoLimits(machine, plan ?? "small")[key as AutoLimit];
      } else if (value !== undefined) limits[key] = value;
    }
  }

  const projects: Project[] = [];
  const list = child(root, "projects");
  if (!list) report("missing", "projects", 1);
  else if (!isSeq(list.value)) report("invalid", "projects", list.line, { expected: "list" });
  else {
    const seen = { id: new Set<string>(), code: new Set<string>(), repo: new Set<string>() };
    list.value.items.forEach((item, i) => {
      const path = `projects[${i}]`;
      if (!isMap(item)) return report("invalid", path, lineOf(item as Node), { expected: "map" });
      checkKeys(item, path, ["id", "name", "code", "repo", "path", "stack", "priority", "active"]);
      const project = {
        id: read(item, path, "id", "a-z 0-9 -", matching(/^[a-z0-9][a-z0-9-]*$/)),
        name: read(item, path, "name", "text", matching(/\S/)),
        code: read(item, path, "code", "2–4 A-Z", matching(/^[A-Z]{2,4}$/)),
        repo: read(item, path, "repo", "owner/name", matching(/^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/)),
        path: read(item, path, "path", "~/… | /…", matching(/^(~\/|\/)/)),
        stack: read(item, path, "stack", STACKS.join(" | "), oneOf(STACKS)),
        priority: read(item, path, "priority", "1–999", integer(1, 999)),
        active: read(item, path, "active", "true | false", isBoolean),
      };
      for (const key of ["id", "code", "repo"] as const) {
        const value = project[key]?.toLowerCase();
        if (value === undefined) continue;
        if (seen[key].has(value)) report("duplicate", `${path}.${key}`, child(item, key)?.line ?? 1, { value });
        seen[key].add(value);
      }
      projects.push(project as Project);
      return undefined;
    });
  }

  let aoEnabled = false;
  const ao = child(root, "ao");
  if (ao) {
    if (!isMap(ao.value)) report("invalid", "ao", ao.line, { expected: "map" });
    else {
      checkKeys(ao.value, "ao", ["enabled"]);
      aoEnabled = read(ao.value, "ao", "enabled", "true | false", isBoolean) ?? false;
    }
  }

  const sessions: Config["sessions"] = { enabled: true, command: null };
  const sessionsNode = child(root, "sessions");
  if (sessionsNode) {
    const node = sessionsNode.value;
    if (!isMap(node)) report("invalid", "sessions", sessionsNode.line, { expected: "map" });
    else {
      checkKeys(node, "sessions", ["enabled", "command"]);
      if (child(node, "enabled")) sessions.enabled = read(node, "sessions", "enabled", "true | false", isBoolean) ?? true;
      if (child(node, "command")) sessions.command = read(node, "sessions", "command", "~/… | /…", matching(/^(~\/|\/)/)) ?? null;
    }
  }

  const sources: Source[] = [];
  const sourceList = child(root, "sources");
  if (sourceList) {
    if (!isSeq(sourceList.value)) report("invalid", "sources", sourceList.line, { expected: "list" });
    else {
      sourceList.value.items.forEach((item, i) => {
        const path = `sources[${i}]`;
        if (!isMap(item)) return report("invalid", path, lineOf(item as Node), { expected: "map" });
        checkKeys(item, path, ["id", "name", "command", "project"]);
        const ids = projects.map((p) => p.id);
        const source = {
          id: read(item, path, "id", "a-z 0-9 -", matching(/^[a-z0-9][a-z0-9-]*$/)),
          name: read(item, path, "name", "text", matching(/\S/)),
          command: read(item, path, "command", "~/… | /…", matching(/^(~\/|\/)/)),
          project: child(item, "project") ? read(item, path, "project", ids.join(" | "), oneOf(ids)) : null,
        };
        if (source.id && sources.some((s) => s.id === source.id)) report("duplicate", `${path}.id`, child(item, "id")?.line ?? 1, { value: source.id });
        sources.push(source as Source);
        return undefined;
      });
    }
  }

  if (problems.length > 0 || !language) return { ok: false, problems: problems.sort((a, b) => a.line - b.line) };
  return { ok: true, config: { language, limits: limits as Limits, projects, ao: { enabled: aoEnabled }, sessions, sources } };
}

export const SAMPLE_CONFIG = `# Courtside config. Docs: https://github.com/vanhuy-30/agent-courtside
language: vi            # vi | en
ai_plan: small          # small | medium | large. What your AI account allows, for example Claude Pro, Max 5x, Max 20x
limits:                 # auto follows this machine (and ai_plan). A number always wins.
  active_projects: 2
  running_tasks: auto   # 1-5
  review_queue: 3
  heavy_jobs: auto
  min_free_memory_percent: auto
  fouls_before_stop: 2
  stale_hours: 24
projects: []
# projects:
#   - id: shop-app        # lowercase letters, digits, dashes
#     name: Shop App
#     code: SHOP          # 2-4 capital letters
#     repo: owner/shop-app
#     path: ~/Develops/shop-app
#     stack: flutter      # flutter | web | backend | other
#     priority: 1         # lower runs first
#     active: true
sessions:
  enabled: true           # follow the Claude Code sessions on this machine (names and states only)
# sources:                # tasks from other tools, see docs/connectors.md
#   - id: tracker
#     name: Our tracker
#     command: ~/bin/my-connector
#     project: shop-app   # for tasks that name no project
ao:
  enabled: false          # experimental
`;
