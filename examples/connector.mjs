#!/usr/bin/env node
// A connector for Courtside: asks your tool for your open tasks and prints them as JSON.
// Copy this file out of the repository, change the three marked places, then: chmod +x <file>
// Format: https://github.com/vanhuy-30/agent-courtside/blob/main/docs/connectors.md
import { execFileSync } from "node:child_process";

// 1. The address that lists your open tasks. Only ask for what you may see.
const LIST = "https://tracker.example.com/api/tasks?assignee=me&status=open";

// 2. The key. Never write it into this file. On macOS, store it once with:
//    security add-generic-password -a "$USER" -s courtside-tracker -w
const key = process.env.TRACKER_KEY ?? execFileSync("security", ["find-generic-password", "-s", "courtside-tracker", "-w"], { encoding: "utf8" }).trim();

const answer = await fetch(LIST, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
if (!answer.ok) {
  // The last line on stderr is what Courtside shows. Keep the key out of it.
  console.error(`the tracker answered ${answer.status}`);
  process.exit(1);
}

// 3. From the fields of your tool to those of Courtside.
const tasks = (await answer.json()).map((t) => ({
  id: t.id,
  title: t.name,
  body: t.description,
  status: t.status,
  done: t.closed === true,
  url: t.link,
  // project: "shop-app",
}));
console.log(JSON.stringify(tasks));
