import { readFileSync } from "node:fs";
import { noteStop } from "../adapters/sessions.ts";

/** Called by Claude Code, not by people. It must never get in the way, so every problem is swallowed. */
export function hook(args: string[]): number {
  if (args[0] !== "stop-failure") return 0;
  try {
    const input = JSON.parse(readFileSync(0, "utf8")) as { session_id?: unknown; error?: unknown };
    noteStop(input.session_id, input.error);
  } catch {
    // Nothing useful was sent.
  }
  return 0;
}
