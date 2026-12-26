/** One wide view, closer ones for big moments, and the hand of the person, which always wins. */
import * as THREE from "three";

const FULL = Math.PI * 2;
const HOME = { yaw: 0.05, pitch: 0.335, zoom: 1, x: 0, z: 0 };
const KEYS = ["yaw", "pitch", "dist", "x", "y", "z"] as const;
type View = Record<(typeof KEYS)[number], number>;
type Triple = readonly [number, number, number];
const between = (x: number, low: number, high: number): number => Math.max(low, Math.min(high, x));

const TURNS = { left: { yaw: -Math.PI / 6 }, right: { yaw: Math.PI / 6 }, up: { pitch: 0.18 }, down: { pitch: -0.18 }, closer: { zoom: 0.78 }, farther: { zoom: 1.28 } } as const;
export type Turn = keyof typeof TURNS;

interface Hooks {
  still: () => boolean;
  repaint: () => void;
  /** The person left the main view, or came back to it. */
  onAway: (away: boolean) => void;
}

export function makeCamera(stage: HTMLElement, canvas: HTMLCanvasElement, { still, repaint, onAway }: Hooks) {
  const camera = new THREE.PerspectiveCamera(22, 2.4, 1, 140);
  /** What the person chose: how far around, how high, how close, and where to look. */
  const mine = { ...HOME };
  const cam: View = { yaw: HOME.yaw, pitch: HOME.pitch, dist: 40, x: 0, y: 2.2, z: -0.6 };
  const speed: View = { yaw: 0, pitch: 0, dist: 0, x: 0, y: 0, z: 0 };
  let far = 40;
  let shot: (View & { w: number }) | null = null;
  let narrow = false;
  let calm = true;
  /** The person moved the camera during a big moment, so the rest of it is watched from there. */
  let ownView = false;
  let filming = false;
  /** On a phone only a part of the street fits. This is the part with news. */
  let focus = 0;
  let shake = 0;
  const lens = Math.tan((camera.fov * Math.PI) / 360);

  /** Moves towards `p`, looking at `t`. A higher `w` arrives sooner. */
  function film(p: Triple, t: Triple, w: number): void {
    if (still() || ownView) return;
    filming = true;
    const [dx, dy, dz] = [p[0] - t[0], p[1] - t[1], p[2] - t[2]] as const;
    const away = Math.hypot(dx, dy, dz);
    shot = { yaw: Math.atan2(dx, dz), pitch: Math.asin(dy / away), dist: away * Math.max(1, 1.5 / camera.aspect), x: t[0], y: t[1], z: t[2], w };
    calm = false;
  }
  function endShot(whole = false): void {
    shot = null;
    if (whole) filming = ownView = false;
  }
  function resize(): void {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    if (!w || !h) return;
    camera.aspect = w / h;
    narrow = camera.aspect < 1.65;
    far = (narrow ? Math.max(5.2, 5.5 * camera.aspect) : 14.6) / (camera.aspect * lens);
    camera.updateProjectionMatrix();
  }
  function aim(dt: number): void {
    const own: View = { yaw: mine.yaw, pitch: mine.pitch, dist: far * mine.zoom, x: (narrow ? focus : 0) + mine.x, y: narrow ? 2.5 : 2.2 - (1 - Math.min(1, mine.zoom)) * 0.7, z: (narrow ? -1.2 : -0.6) + mine.z };
    const to = { ...(shot ?? own) };
    to.yaw += Math.round((cam.yaw - to.yaw) / FULL) * FULL;
    // The camera walks around the street and never through it. Under the hand of the person it follows at once.
    const w = shot ? shot.w : calm ? 16 : 3.2;
    let rest = 0;
    for (const k of KEYS) {
      if (!dt) {
        cam[k] = to[k];
        speed[k] = 0;
        continue;
      }
      const off = cam[k] - to[k];
      const push = (speed[k] + w * off) * dt;
      const fade = Math.exp(-w * dt);
      speed[k] = (speed[k] - w * push) * fade;
      cam[k] = to[k] + (off + push) * fade;
      rest = Math.max(rest, Math.abs(cam[k] - to[k]));
    }
    if (!shot && rest < 0.04) calm = true;
    const flat = Math.cos(cam.pitch) * cam.dist;
    camera.position.set(cam.x + Math.sin(cam.yaw) * flat, Math.max(0.7, cam.y + Math.sin(cam.pitch) * cam.dist), cam.z + Math.cos(cam.yaw) * flat);
    camera.lookAt(cam.x, cam.y, cam.z);
    shake = Math.max(0, shake - dt * 2.2);
    if (shake > 0) {
      camera.position.y += Math.sin(performance.now() / 11) * shake * 0.09;
      camera.rotation.z += Math.sin(performance.now() / 17) * shake * 0.006;
    }
  }

  function steer({ yaw = 0, pitch = 0, zoom = 1, right = 0, back = 0 }): void {
    mine.yaw += yaw;
    mine.pitch = between(mine.pitch + pitch, 0.09, 1.35);
    mine.zoom = between(mine.zoom * zoom, 0.24, 1.3);
    const [s, c] = [Math.sin(mine.yaw), Math.cos(mine.yaw)];
    mine.x = between(mine.x + c * right + s * back, -13, 13);
    mine.z = between(mine.z - s * right + c * back, -6, 8);
    if (shot) calm = false;
    shot = null;
    ownView = filming;
    if (still()) calm = true;
    onAway(true);
    repaint();
  }
  function turnTo(turn: Turn): void {
    steer(TURNS[turn]);
    calm = still();
  }
  function goHome(): void {
    Object.assign(mine, HOME);
    calm = ownView = false;
    onAway(false);
    repaint();
  }

  // ---- Fingers and mouse ----
  const fingers = new Map<number, { x: number; y: number; x0: number; y0: number }>();
  let dragged = false;
  let pinch = 0;
  const off = new AbortController();
  const listen = <K extends keyof HTMLElementEventMap>(type: K, on: (e: HTMLElementEventMap[K]) => void, options: AddEventListenerOptions = {}): void => canvas.addEventListener(type, on, { ...options, signal: off.signal });
  listen("contextmenu", (e) => e.preventDefault());
  listen("pointerdown", (e) => {
    if (!fingers.size) dragged = false;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    pinch = 0;
  });
  listen("pointermove", (e) => {
    const f = fingers.get(e.pointerId);
    if (!f || (!dragged && fingers.size < 2 && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < 5)) return;
    if (!dragged) {
      dragged = true;
      canvas.setPointerCapture(e.pointerId);
      stage.classList.add("dragging");
    }
    const [dx, dy] = [e.clientX - f.x, e.clientY - f.y];
    Object.assign(f, { x: e.clientX, y: e.clientY });
    const [a, b] = [...fingers.values()];
    if (a && b) {
      const wide = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch && wide) steer({ zoom: pinch / wide, yaw: (-dx / 2) * 0.005 });
      pinch = wide;
      return;
    }
    const unit = (2 * cam.dist * lens) / stage.clientHeight;
    const touch = e.pointerType === "touch";
    if (e.shiftKey || e.buttons & 2) steer({ right: -dx * unit, back: (-dy * unit) / Math.max(0.35, Math.sin(cam.pitch)) });
    // One finger walks along the street on a phone. Two fingers turn and zoom.
    else if (touch && narrow) steer({ right: -dx * unit });
    else steer({ yaw: -dx * 0.0055, pitch: touch ? 0 : dy * 0.004 });
  });
  for (const type of ["pointerup", "pointercancel"] as const) {
    listen(type, (e) => {
      fingers.delete(e.pointerId);
      pinch = 0;
      if (!fingers.size) stage.classList.remove("dragging");
    });
  }
  // A plain wheel still scrolls the page. With Ctrl or Cmd, or a pinch on the trackpad, it zooms.
  listen("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    steer({ zoom: Math.exp(between(e.deltaY, -60, 60) * 0.008) });
  }, { passive: false });

  return {
    camera, film, endShot, resize, aim, turnTo, goHome,
    look: (x: number): void => void (focus = between(x, -9, 9)),
    shake: (force: number): void => void (shake = Math.max(shake, force)),
    /** A close view of a moment, so quiet labels step back. */
    closeUp: (): boolean => shot !== null,
    moving: (): boolean => !calm || shot !== null || fingers.size > 0,
    dragged: (): boolean => dragged,
    /** Pixels for one step in the scene. */
    scale: (): number => stage.clientHeight / (2 * cam.dist * lens),
    dispose: (): void => off.abort(),
  };
}
