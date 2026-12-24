import type { Priority, RawIssue, Size, StatusLabel } from "./types.ts";

export const STATUS_LABELS: readonly StatusLabel[] = ["blocked", "doing", "ready", "backlog"];
export const PRIORITIES: readonly Priority[] = ["p0", "p1", "p2"];
export const SIZES: readonly Size[] = ["s", "m", "l"];

export const label = (value: StatusLabel | Priority | Size): string => `cs:${value}`;

/** Every label Courtside creates, with a colour and an English description. */
export const LABEL_DEFINITIONS: readonly { name: string; color: string; description: string }[] = [
  { name: "cs:backlog", color: "C5D0CC", description: "Courtside: not ready to start" },
  { name: "cs:ready", color: "1D6B45", description: "Courtside: ready for an agent" },
  { name: "cs:doing", color: "1F4FA3", description: "Courtside: an agent is working on it" },
  { name: "cs:blocked", color: "B93A10", description: "Courtside: waiting for a decision" },
  { name: "cs:p0", color: "B93A10", description: "Courtside: highest priority" },
  { name: "cs:p1", color: "E3BD85", description: "Courtside: high priority" },
  { name: "cs:p2", color: "D3DCD8", description: "Courtside: normal priority" },
  { name: "cs:s", color: "EDF2F0", description: "Courtside: small" },
  { name: "cs:m", color: "D3DCD8", description: "Courtside: medium" },
  { name: "cs:l", color: "9DAEA8", description: "Courtside: large, split it first" },
];

/** Status labels on an issue, strongest first: blocked > doing > ready > backlog. */
export function statusLabelsOf(labels: readonly string[]): StatusLabel[] {
  return STATUS_LABELS.filter((s) => labels.includes(label(s)));
}

export function priorityOf(labels: readonly string[]): Priority {
  return PRIORITIES.find((p) => labels.includes(label(p))) ?? "p2";
}

/** With several size labels the largest wins, so an oversized task is never let through. */
export function sizeOf(labels: readonly string[]): Size | null {
  return [...SIZES].reverse().find((s) => labels.includes(label(s))) ?? null;
}

export const isManaged = (issue: Pick<RawIssue, "labels">): boolean => statusLabelsOf(issue.labels).length > 0;

const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
export const isTrusted = (association: string): boolean => TRUSTED.has(association);
