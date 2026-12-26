import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { streetOf, type Person } from "../../core/street.ts";
import { useBoard } from "../context.ts";
import { useWords } from "../i18n.ts";
import { navigate, pullAddress, taskAddress, useAddress } from "../router.tsx";
import type { Turn } from "../street/camera.ts";
import type { StreetMode } from "../street/mode.ts";
import { graphicsPower } from "../street/power.ts";
import type { StreetScene } from "../street/scene.ts";
import { COLOURS } from "./parts.tsx";

const OUTSIDE = "#55645f";
const BUTTONS: readonly { turn: Turn; path: string }[] = [
  { turn: "left", path: "M4 10a8.5 8.5 0 1 1-.4 5.5M4 4v6h6" },
  { turn: "right", path: "M20 10a8.5 8.5 0 1 0 .4 5.5M20 4v6h-6" },
  { turn: "up", path: "M5 15l7-7 7 7" },
  { turn: "down", path: "M5 9l7 7 7-7" },
  { turn: "closer", path: "M12 5v14M5 12h14" },
  { turn: "farther", path: "M5 12h14" },
];
const teamColour = (look: number): string => (look < 0 ? "" : getComputedStyle(document.documentElement).getPropertyValue(`--team-${(look % COLOURS) + 1}`).trim()) || OUTSIDE;

interface Props {
  mode: Exclude<StreetMode, "hidden">;
  setMode: (mode: StreetMode) => void;
  /** The person or list line that the mouse is over. */
  lit: string | null;
  onPoint: (person: Person | null) => void;
  onFaces: (faces: ReadonlyMap<number, string>) => void;
}

export function StreetView(props: Props) {
  const { t } = useWords();
  const [power, setPower] = useState(graphicsPower);
  if (power === "ready") return <Stage {...props} onLost={() => setPower("none")} />;
  return (
    <p className="no-street row">
      <span>{t(`street.power.${power}`)}</span>
      {power === "software" && (
        <button
          type="button"
          className="act"
          onClick={() => {
            props.setMode("still");
            setPower("ready");
          }}
        >
          {t("street.anyway")}
        </button>
      )}
    </p>
  );
}

/** The neighbourhood. It repeats what the lists below say, so it is hidden from screen readers except for its buttons. */
function Stage({ mode, setMode, lit, onPoint, onFaces, onLost }: Props & { onLost: () => void }) {
  const { t } = useWords();
  const { state } = useBoard();
  const address = useAddress();
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<StreetScene | null>(null);
  const [away, setAway] = useState(false);
  const [slow, setSlow] = useState(false);
  const street = useMemo(() => streetOf(state), [state]);

  const open = useEffectEvent((person: Person): void => {
    if (person.task) navigate(taskAddress(address, person.task), { panel: true });
    else if (person.pull) navigate(pullAddress(address, person.pull), { panel: true });
    else document.querySelector(`[data-person="${CSS.escape(person.id)}"]`)?.scrollIntoView({ block: "center", behavior: moving ? "smooth" : "instant" });
  });
  const point = useEffectEvent(onPoint);
  const showFaces = useEffectEvent((made: StreetScene): void => onFaces(made.faces([...state.projects.map((_, look) => look), -1])));
  const giveUp = useEffectEvent(onLost);
  /** The scene stops by itself on a slow machine. That is not a choice, so it is not remembered. */
  const moving = mode === "moving" && !slow;
  const startsMoving = useEffectEvent(() => moving);

  useEffect(() => {
    const stage = host.current;
    if (!stage) return;
    let made: StreetScene | null = null;
    let closed = false;
    // The scene is a file of its own, so the lists never wait for it.
    void import("../street/scene.ts")
      .then(({ openStreet }) => (closed ? null : openStreet(stage, { t, colour: teamColour, moving: startsMoving(), onOpen: open, onPoint: point, onAway: setAway, onSlow: () => setSlow(true), onLost: giveUp })))
      .then((opened) => {
        if (closed || !opened) return opened?.dispose();
        made = opened;
        setScene(opened);
        showFaces(opened);
      })
      .catch(() => !closed && giveUp());
    return () => {
      closed = true;
      made?.dispose();
      setScene(null);
    };
  }, [t]);

  useEffect(() => scene?.show(street), [scene, street]);
  useEffect(() => scene?.setMoving(moving), [scene, moving]);
  useEffect(() => scene?.light(lit), [scene, lit]);

  return (
    <section className="street" aria-label={t("street.name")}>
      <div className="scene" ref={host} aria-hidden="true" />
      {!scene && <p className="opening muted">{t("street.opening")}</p>}
      {slow && <p className="slow">{t("street.slow")}</p>}
      {street.hidden > 0 && <p className="crowd">{t("street.hidden", { count: street.hidden })}</p>}
      <div className="steer" role="group" aria-label={t("street.view")}>
        {away && (
          <button type="button" className="word" onClick={() => scene?.steer("home")}>
            {t("street.turn.home")}
          </button>
        )}
        {BUTTONS.map(({ turn, path }) => (
          <button key={turn} type="button" className={turn} aria-label={t(`street.turn.${turn}`)} title={t(`street.turn.${turn}`)} onClick={() => scene?.steer(turn)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={path} />
            </svg>
          </button>
        ))}
        <button
          type="button"
          className="word"
          onClick={() => {
            setSlow(false);
            setMode(moving ? "still" : "moving");
          }}
        >
          {t(moving ? "street.pause" : "street.play")}
        </button>
        <button type="button" className="word" onClick={() => setMode("hidden")}>
          {t("street.hide")}
        </button>
      </div>
    </section>
  );
}
