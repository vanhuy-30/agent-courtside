import { exec } from "../adapters/exec.ts";
import { toMessage } from "../adapters/errors.ts";
import { whoAmI } from "../adapters/gh.ts";
import { missingLabels, repoAccess } from "../adapters/github.ts";
import { binDir, configPath, expandHome, isDirectory, loadConfig, thisMachine } from "../adapters/home.ts";
import { readSource } from "../adapters/sources.ts";
import { listSessions } from "../adapters/sessions.ts";
import type { Config, Message } from "../core/types.ts";
import { installedIsCurrent } from "./setup.ts";
import { print, printJson, say, sayMessage } from "./say.ts";
import { CourtsideError } from "../adapters/errors.ts";

type Level = "ok" | "warning" | "error";
interface Check {
  level: Level;
  message: Message;
  detail?: Message[];
}

const MARK: Record<Level, string> = { ok: "✓", warning: "!", error: "✗" };

async function checkRepo(project: Config["projects"][number]): Promise<Check[]> {
  const { repo, id } = project;
  const path = expandHome(project.path);
  const folder: Check = isDirectory(path) ? { level: "ok", message: { code: "cli.doctor.path", params: { id, path } } } : { level: "error", message: { code: "cli.doctor.path_missing", params: { id, path } } };
  try {
    const access = await repoAccess(repo);
    if (!access.canWrite) return [folder, { level: "error", message: { code: "cli.doctor.repo_readonly", params: { repo } } }];
    if (!access.hasIssues) return [folder, { level: "error", message: { code: "cli.doctor.repo_no_issues", params: { repo } } }];
    const missing = await missingLabels(repo);
    return [
      folder,
      { level: "ok", message: { code: "cli.doctor.repo", params: { repo } } },
      missing.length ? { level: "warning", message: { code: "cli.doctor.labels_missing", params: { repo, id, count: missing.length } } } : { level: "ok", message: { code: "cli.doctor.labels", params: { repo } } },
    ];
  } catch (error) {
    return [folder, { level: "error", message: { code: "cli.doctor.repo_failed", params: { repo } }, detail: [toMessage(error)] }];
  }
}

export async function doctor(json: boolean): Promise<number> {
  const checks: Check[] = [];
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  checks.push({ level: major > 22 || (major === 22 && minor >= 12) ? "ok" : "error", message: { code: "cli.doctor.node", params: { version: process.versions.node } } });
  checks.push({ level: (await exec("git", ["--version"])).code === 0 ? "ok" : "error", message: { code: "cli.doctor.git" } });

  let loggedIn = false;
  try {
    checks.push({ level: "ok", message: { code: "cli.doctor.gh", params: { login: await whoAmI() } } });
    loggedIn = true;
  } catch (error) {
    checks.push({ level: "error", message: { code: "cli.doctor.gh_failed" }, detail: [toMessage(error)] });
  }

  try {
    const config = loadConfig();
    checks.push({ level: "ok", message: { code: "cli.doctor.config", params: { path: configPath() } } });
    const { running_tasks: running, heavy_jobs: heavy, min_free_memory_percent: free } = config.limits;
    const { memoryGb, cores } = thisMachine();
    checks.push({ level: "ok", message: { code: "cli.doctor.limits", params: { running, heavy, free, memory: Math.round(memoryGb), cores } } });
    if (config.sessions.enabled) {
      try {
        checks.push({ level: "ok", message: { code: "cli.doctor.sessions", params: { count: (await listSessions(config)).sessions.length } } });
      } catch (error) {
        checks.push({ level: "warning", message: { code: "cli.doctor.sessions_failed" }, detail: [toMessage(error)] });
      }
    }
    for (const source of config.sources) {
      try {
        checks.push({ level: "ok", message: { code: "cli.doctor.source", params: { name: source.name, count: (await readSource(source, config)).tasks.length } } });
      } catch (error) {
        checks.push({ level: "warning", message: { code: "cli.doctor.source_failed", params: { name: source.name } }, detail: [toMessage(error)] });
      }
    }
    if (loggedIn) checks.push(...(await Promise.all(config.projects.map(checkRepo))).flat());
  } catch (error) {
    const reasons = error instanceof CourtsideError ? error.reasons : [];
    checks.push({ level: "error", message: { code: "cli.doctor.config", params: { path: configPath() } }, detail: [toMessage(error), ...reasons] });
  }
  const current = installedIsCurrent();
  const code = current === null ? "cli.doctor.bin_unknown" : current ? "cli.doctor.bin" : "cli.doctor.bin_old";
  checks.push({ level: current ? "ok" : "warning", message: { code, params: { path: binDir() } } });

  const ok = checks.every((c) => c.level !== "error");
  if (json) printJson({ ok, checks: checks.map((c) => ({ level: c.level, code: c.message.code, message: sayMessage(c.message), detail: (c.detail ?? []).map(sayMessage) })) });
  else
    for (const c of checks) {
      print(`${MARK[c.level]} ${say(c.message.code, c.message.params)}`);
      for (const d of c.detail ?? []) print(`    ${sayMessage(d)}`);
    }
  return ok ? 0 : 1;
}
