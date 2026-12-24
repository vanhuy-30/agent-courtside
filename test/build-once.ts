import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    program: string;
  }
}

/** Bundles the CLI outside plugin/dist, so tests never touch the committed copy. */
export default function setup(project: TestProject): () => void {
  const dir = mkdtempSync(join(tmpdir(), "courtside-build-"));
  execFileSync(process.execPath, ["scripts/build.mjs", "--cli-only", "--out", dir], { stdio: "inherit" });
  project.provide("program", join(dir, "courtside.mjs"));
  return () => rmSync(dir, { recursive: true, force: true });
}
