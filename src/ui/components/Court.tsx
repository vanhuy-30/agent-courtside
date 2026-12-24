import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { Task, Zone } from "../../core/types.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { Link, taskAddress, useAddress } from "../router.tsx";
import { useCode, useColour, useMeta } from "./parts.tsx";

const MAX = 4;
type Spot = readonly [x: number, y: number];

/** Fixed places, in percent of the court. Keyed by how many players share the zone. */
const ZONES: readonly { zone: Zone; label: number; inside: boolean; spots: Record<number, readonly Spot[]> }[] = [
  { zone: "perimeter", label: 2.5, inside: false, spots: { 1: [[13, 48]], 2: [[13, 30], [13, 66]], 3: [[13, 24], [13, 49], [13, 74]], 4: [[13, 20], [13, 40], [13, 60], [13, 80]] } },
  { zone: "mid", label: 33, inside: false, spots: { 1: [[45, 48]], 2: [[45, 32], [45, 64]], 3: [[45, 24], [45, 48], [45, 72]], 4: [[45, 20], [45, 40], [45, 60], [45, 80]] } },
  { zone: "paint", label: 61.5, inside: true, spots: { 1: [[70, 48]], 2: [[70, 41], [70, 66]], 3: [[65.2, 41], [75, 41], [65.2, 66]], 4: [[65.2, 41], [75, 41], [65.2, 66], [75, 66]] } },
  { zone: "rim", label: 82, inside: true, spots: { 1: [[87.5, 70]], 2: [[85.3, 70], [94.6, 70]], 3: [[85.3, 38], [85.3, 70], [94.6, 70]], 4: [[85.3, 38], [94.6, 38], [85.3, 70], [94.6, 70]] } },
];

export function Court() {
  const { t } = useWords();
  const { tasks } = useBoard().state;
  const address = useAddress();
  const court = useRef<HTMLDivElement>(null);
  useMovement(court);

  return (
    <section className="court" ref={court} aria-label={t("ui.court.label")}>
      <Floor />
      {ZONES.map(({ zone, label, inside, spots }) => {
        const inZone = tasks.filter((task) => task.zone === zone).sort((a, b) => Date.parse(a.since) - Date.parse(b.since));
        const shown = inZone.slice(0, MAX);
        const places = spots[shown.length] ?? [];
        return (
          <section key={zone} className={inside ? "in" : undefined} aria-labelledby={`zone-${zone}`}>
            <h3 className="zone" id={`zone-${zone}`} style={{ "--x": `${label}%` } as CSSProperties}>
              {t(`ui.zone.${zone}`)}
              {inZone.length > MAX && (
                <Link href={zone === "perimeter" ? "/board#doing" : "/board#review"}>{t("ui.court.more", { count: inZone.length - MAX })}</Link>
              )}
              <span>{t(`ui.zone.${zone}_hint`)}</span>
            </h3>
            {shown.length === 0 && <p className="empty">{t("ui.court.empty")}</p>}
            <ul>
              {shown.map((task, i) => (
                <Player key={task.ref} task={task} spot={places[i] as Spot} small={places.some(([x]) => x !== places[0]?.[0])} href={taskAddress(address, task.ref)} />
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

function Player({ task, spot, small, href }: { task: Task; spot: Spot; small: boolean; href: string }) {
  const colour = useColour();
  const code = useCode();
  const meta = useMeta();
  const { since } = useWords();
  return (
    <li className={small ? "p small" : "p"} data-ref={task.ref} style={{ ...colour(task.projectId), "--x": `${spot[0]}%`, "--y": `${spot[1]}%` } as CSSProperties}>
      <Link href={href} panel title={task.title}>
        <span className="jersey">{task.number}</span>
        <b>{task.title}</b>
        <i>
          {code(task.projectId)}
          {!small && ` · ${task.status === "doing" ? since(task.since) : meta(task)}`}
        </i>
      </Link>
    </li>
  );
}

/** Slides a player from the old place to the new one. It is the only motion in the app. */
function useMovement(court: React.RefObject<HTMLElement | null>): void {
  const places = useRef(new Map<string, { zone: string; x: number; y: number }>());
  useLayoutEffect(() => {
    const root = court.current;
    if (!root) return;
    const origin = root.getBoundingClientRect();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, { zone: string; x: number; y: number }>();
    for (const player of root.querySelectorAll<HTMLElement>("[data-ref]")) {
      const ref = player.dataset["ref"] ?? "";
      const box = player.getBoundingClientRect();
      const now = { zone: player.closest("section")?.getAttribute("aria-labelledby") ?? "", x: box.x - origin.x, y: box.y - origin.y };
      const before = places.current.get(ref);
      if (before && before.zone !== now.zone && !still) {
        player.animate([{ translate: `calc(var(--shift-x) + ${before.x - now.x}px) calc(var(--shift-y) + ${before.y - now.y}px)` }, { translate: "var(--shift-x) var(--shift-y)" }], { duration: 350, easing: "ease-in-out" });
      }
      next.set(ref, now);
    }
    places.current = next;
  });
}

const Floor = () => (
  <svg viewBox="0 0 940 560" preserveAspectRatio="none" aria-hidden="true">
    <path fill="var(--floor2)" d="M0 70h940v70H0zM0 210h940v70H0zM0 350h940v70H0zM0 490h940v70H0z" />
    <rect x="560" y="120" width="380" height="350" fill="var(--paint)" />
    <g fill="none" stroke="var(--court)" strokeWidth="3">
      <rect x="560" y="120" width="380" height="350" />
      <path d="M560 210a85 85 0 0 0 0 170" />
      <path d="M940 40H700C420 40 285 160 285 295S420 550 700 550H940" />
      <path d="M0 215a80 80 0 0 1 0 160" />
      <path d="M900 250v90" strokeWidth="6" />
    </g>
    <circle cx="878" cy="295" r="17" fill="none" stroke="var(--rim)" strokeWidth="5" />
  </svg>
);
