import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STACKS } from "../../src/core/config.ts";

const read = (path: string): string => readFileSync(path, "utf8");
const rules = readdirSync("plugin/rules");
const skills = readdirSync("plugin/skills");

describe("plugin files", () => {
  it.each(rules)("rule %s stays under 16 KB and gives the full path of the command", (file) => {
    const text = read(`plugin/rules/${file}`);
    expect(statSync(`plugin/rules/${file}`).size).toBeLessThan(16_000);
    expect(text.replaceAll("~/.courtside/bin/courtside", "")).not.toMatch(/`courtside /);
  });
  it.each(skills)("skill %s calls the bundled program and only files that exist", (skill) => {
    const text = read(`plugin/skills/${skill}/SKILL.md`);
    expect(text).toContain('node "${CLAUDE_PLUGIN_ROOT}/dist/courtside.mjs"');
    for (const [, path] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+\w)/g)) if (path !== "templates/stacks") expect(existsSync(`plugin/${path}`), path).toBe(true);
  });
  it("have hints for every stack", () => {
    for (const stack of STACKS) expect(existsSync(`plugin/templates/stacks/${stack}.md`)).toBe(true);
  });
  it("share one version", () => {
    const version = (path: string): string => (JSON.parse(read(path)) as { version: string }).version;
    expect(version("plugin/.claude-plugin/plugin.json")).toBe(version("package.json"));
  });
});
