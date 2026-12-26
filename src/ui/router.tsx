import type { WorkSource } from "../core/draft.ts";
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

/** The whole address is state: page, filters and the open task. */
const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((l) => l());
window.addEventListener("popstate", notify);

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useAddress(): URL {
  return new URL(useSyncExternalStore(subscribe, () => window.location.href));
}

export function navigate(to: string, options: { replace?: boolean; panel?: boolean } = {}): void {
  const state = options.panel ? { openedPanel: true } : null;
  if (options.replace) history.replaceState(state, "", to);
  else history.pushState(state, "", to);
  notify();
}

/** The same address with some query values changed. Null removes one. */
export function withQuery(address: URL, changes: Record<string, string | null>): string {
  const next = new URL(address);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) next.searchParams.delete(key);
    else next.searchParams.set(key, value);
  }
  return `${next.pathname}${next.search}`;
}

export const taskAddress = (address: URL, ref: string): string => withQuery(address, { task: ref.replace("#", "/") });

export const pullAddress = (address: URL, ref: string): string => withQuery(address, { pr: ref.replace("#", "/") });

function refIn(address: URL, key: string): string | null {
  const m = /^([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(address.searchParams.get(key) ?? "");
  return m ? `${m[1]}#${m[2]}` : null;
}
export const openTaskRef = (address: URL): string | null => refIn(address, "task");
export const openPullRef = (address: URL): string | null => refIn(address, "pr");

/** A draft takes the place of the panel it was opened from. Back returns to it. */
export function draftAddress(address: URL, source: WorkSource): string {
  const value = source.kind === "goal" ? "goal" : source.kind === "source" ? `source/${source.sourceId}/${source.id}` : `${source.kind}/${source.ref.replace("#", "/")}`;
  return withQuery(address, { draft: value, task: null, pr: null });
}

export function openDraft(address: URL): WorkSource | null {
  const value = address.searchParams.get("draft") ?? "";
  if (value === "goal") return { kind: "goal" };
  const ref = /^(task|pull)\/([\w.-]+\/[\w.-]+)\/(\d+)$/.exec(value);
  if (ref) return { kind: ref[1] as "task" | "pull", ref: `${ref[2]}#${ref[3]}` };
  const source = /^source\/([a-z0-9-]+)\/(.+)$/.exec(value);
  return source ? { kind: "source", sourceId: source[1] as string, id: source[2] as string } : null;
}

/** Goes back when the panel was opened from this page, so Back does not reopen it. */
export function closePanel(address: URL): void {
  if ((history.state as { openedPanel?: boolean } | null)?.openedPanel) history.back();
  else navigate(withQuery(address, { task: null, pr: null, draft: null }), { replace: true });
}

export function Link({ href, panel, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; panel?: boolean }) {
  const follow = (event: MouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href, { panel });
  };
  return <a href={href} onClick={follow} {...rest} />;
}
