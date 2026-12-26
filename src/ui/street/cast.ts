/** How everyone in the street moves. */
import * as THREE from "three";
import type { Person } from "../../core/street.ts";
import type { Ball } from "./balls.ts";
import type { Rig } from "./people.ts";

const { sin, cos, abs, max, PI } = Math;
type Arm = readonly [forward: number, out: number];
interface Pose {
  y: number;
  lean: number;
  roll: number;
  twist: number;
  nod: number;
  tilt: number;
  look: number;
  /** Lying on the back when it is a quarter turn. */
  flat: number;
  squash: number;
  /** How fast the limbs get there. */
  sharp: number;
  arms: readonly [Arm, Arm];
  legs: readonly [number, number];
}
type Move = (t: number) => Partial<Pose>;
const STAND: Pose = { y: 0, lean: 0, roll: 0, twist: 0, nod: 0, tilt: 0, look: 0, flat: 0, squash: 0, sharp: 12, arms: [[0, 0.22], [0, 0.22]], legs: [0, 0] };
const pump = (t: number, speed: number): number => 0.5 - cos(t * speed) / 2;
const poses = <K extends string>(all: Record<K, Move>): Record<K, Move> => all;
const run: Move = (t) => ({ y: abs(sin(t * 11)) * 0.14, lean: 0.2, nod: -0.12, legs: [sin(t * 11) * 0.95, -sin(t * 11) * 0.95], arms: [[-sin(t * 11) * 0.95, 0.3], [sin(t * 11) * 0.95, 0.3]], sharp: 26 });

const POSES = poses({
  idle: (t) => ({ y: sin(t * 2.2) * 0.02, nod: sin(t * 1.1) * 0.05, arms: [[sin(t * 1.6) * 0.07, 0.24], [-sin(t * 1.6) * 0.07, 0.24]] }),
  run,
  dribble: (t) => ({ y: abs(sin(t * 4)) * 0.05, lean: 0.13, roll: sin(t * 4) * 0.05, nod: 0.04, legs: [sin(t * 4) * 0.22, -sin(t * 4) * 0.22], arms: [[-0.35, 0.5], [-0.75 - cos(t * 8) * 0.38, 0.12]], sharp: 22 }),
  carry: (t) => ({ ...run(t), arms: [[-1.15, -0.28], [-1.15, -0.28]] }),
  hold: (t) => ({ y: sin(t * 2.4) * 0.025, tilt: sin(t * 1.3) * 0.1, arms: [[-1.12, -0.3], [-1.12, -0.3]] }),
  cheer: (t) => ({ y: abs(sin(t * 7)) * 0.42, tilt: sin(t * 7) * 0.12, arms: [[0, 2.7 + sin(t * 14) * 0.2], [0, 2.7 - sin(t * 14) * 0.2]], legs: [sin(t * 7) * 0.2, -sin(t * 7) * 0.2], sharp: 22 }),
  point: () => ({ lean: 0.08, arms: [[0, 0.45], [-1.55, 0.05]], sharp: 18 }),
  score: (t) => ({ y: abs(sin(t * 4)) * 0.05, arms: [[0, 2.95], [0, 2.95]], sharp: 16 }),
  five: () => ({ arms: [[0, 0.25], [-2.35, 0.1]], lean: 0.08, sharp: 26 }),
  // Work
  read: (t) => ({ y: 0.12, lean: 0.04, nod: 0.16 + sin(t * 0.8) * 0.05, tilt: sin(t * 0.5) * 0.09, look: sin(t * 0.33) * 0.2, legs: [-1.5, -1.5], arms: [[-0.62, 0.05], [-0.62, 0.05]], sharp: 9 }),
  type: (t) => ({ y: 0.12, lean: 0.12, nod: 0.2 + sin(t * 1.3) * 0.05, tilt: sin(t * 0.7) * 0.06, legs: [-1.5, -1.5], arms: [[-1.02 + sin(t * 15) * 0.07, -0.12], [-1.02 + sin(t * 13 + 1) * 0.07, -0.12]], sharp: 18 }),
  nap: (t) => ({ y: 0.12, lean: 0.34, nod: 0.5 + sin(t * 1.6) * 0.04, tilt: 0.3, legs: [-1.5, -1.5], arms: [[-0.95, -0.3], [-0.95, -0.3]], sharp: 7 }),
  call: (t) => ({ y: abs(sin(t * 3.4)) * 0.1, tilt: sin(t * 3.4) * 0.1, arms: [[0, 0.28], [-0.1, 2.6 + sin(t * 9) * 0.3]], sharp: 18 }),
  tend: (t) => ({ lean: 0.1, nod: 0.12, arms: [[-0.95 + sin(t * 2.3) * 0.2, 0], [-1.05 + sin(t * 2.9) * 0.25, -0.1]], tilt: sin(t * 0.8) * 0.08, sharp: 9 }),
  ride: () => ({ y: 0.52, lean: 0.1, legs: [-1.05, -1.05], arms: [[-1.2, 0.12], [-1.2, 0.12]] }),
  // After work
  pullup: (t) => { const k = pump(t, 2.5) ** 0.7; return { y: 1.42 + k * 0.62, arms: [[-0.12, 2.86 - k * 0.72], [-0.12, 2.86 - k * 0.72]], legs: [0.32 + k * 0.3, 0.55 + k * 0.2], nod: -0.22 * k, roll: sin(t * 13) * 0.012 * k, sharp: 24 }; },
  press: (t) => { const k = pump(t, 2.3); return { flat: -PI / 2, y: 0.95, arms: [[-1.57, 0.95 - k * 0.8], [-1.57, 0.95 - k * 0.8]], legs: [0.5, 0.5], nod: 0.15, sharp: 24 }; },
  punch: (t) => { const s = sin(t * 7); return { y: abs(cos(t * 7)) * 0.05, twist: s * 0.32, lean: 0.12, legs: [-0.25, 0.3], arms: [[-1.35 - max(0, s) * 0.25, -0.35 + max(0, -s) * 0.6], [-1.35 - max(0, -s) * 0.25, -0.35 + max(0, s) * 0.6]], sharp: 26 }; },
  hop: (t) => ({ y: abs(sin(t * 5)) * 0.42, arms: [[-0.2, 1.1 + sin(t * 10) * 0.25], [-0.2, 1.1 - sin(t * 10) * 0.25]], legs: [0.6, -0.12], squash: max(0, 0.1 - abs(sin(t * 5)) * 0.4), sharp: 24 }),
  tea: (t) => { const k = max(0, sin(t * 0.9)) ** 0.5; return { y: 0.12, lean: 0.02 - k * 0.08, nod: -0.22 * k, legs: [-1.5, -1.5], arms: [[-0.6, 0.05], [-1.0 - k * 1.05, -0.3]], tilt: sin(t * 0.6) * 0.08, sharp: 9 }; },
  // The drive and the dunk
  drive: (t) => ({ y: abs(sin(t * 10)) * 0.12, lean: 0.3, nod: -0.2, legs: [sin(t * 10) * 1.0, -sin(t * 10) * 1.0], arms: [[-0.5, 0.75], [-0.8 - cos(t * 10) * 0.42, 0.12]], sharp: 28 }),
  bring: (t) => ({ y: abs(sin(t * 8)) * 0.07, lean: 0.12, legs: [sin(t * 8) * 0.6, -sin(t * 8) * 0.6], arms: [[-0.35, 0.45], [-0.75 - cos(t * 8) * 0.38, 0.12]], sharp: 24 }),
  gather: () => ({ squash: 0.17, lean: 0.34, nod: -0.25, arms: [[-0.7, -0.3], [-0.7, -0.3]], legs: [0.45, -0.45], sharp: 26 }),
  windup: () => ({ lean: -0.2, nod: -0.34, arms: [[-3.45, 0.1], [-1.0, 0.9]], legs: [0.75, -1.2], squash: -0.05, sharp: 13 }),
  slam: () => ({ lean: 0.42, nod: 0.05, arms: [[-1.95, -0.05], [-0.7, 1.2]], legs: [0.5, 0.75], sharp: 36 }),
  hang: (t) => ({ lean: 0.05, nod: -0.2, arms: [[-2.75, 0.02], [-2.75, 0.02]], legs: [0.35 + sin(t * 6) * 0.35, 0.2 + sin(t * 6 + 0.5) * 0.35], squash: -0.04, sharp: 20 }),
  fall: () => ({ arms: [[-0.4, 1.9], [-0.4, 1.9]], legs: [-0.35, 0.25], squash: -0.05, sharp: 18 }),
  land: () => ({ squash: 0.24, lean: 0.3, nod: 0.1, arms: [[-0.6, 0.9], [-0.6, 0.9]], legs: [-0.3, 0.3], sharp: 34 }),
  flex: (t) => ({ y: abs(sin(t * 4)) * 0.05, lean: -0.1, nod: -0.15, twist: sin(t * 4) * 0.12, arms: [[-0.2, 1.95 + sin(t * 8) * 0.12], [-0.2, 1.95 + sin(t * 8) * 0.12]], legs: [-0.12, 0.12], sharp: 20 }),
  // The three-pointer
  ready: () => ({ arms: [[-1.45, -0.32], [-1.45, -0.32]], lean: 0.08, squash: 0.04, legs: [-0.1, 0.1], sharp: 20 }),
  dip: () => ({ arms: [[-0.85, -0.3], [-0.85, -0.3]], lean: 0.18, nod: -0.22, squash: 0.2, sharp: 17 }),
  rise: () => ({ arms: [[-2.55, -0.12], [-2.65, -0.1]], lean: -0.05, nod: -0.3, squash: -0.06, legs: [0.1, 0.16], sharp: 17 }),
  follow: () => ({ arms: [[-1.9, 0.1], [-2.55, 0.0]], lean: 0.03, nod: -0.3, squash: -0.03, legs: [0.06, 0.12], sharp: 26 }),
  toss: () => ({ arms: [[-1.55, -0.2], [-1.55, -0.2]], lean: 0.22, legs: [-0.35, 0.35], sharp: 30 }),
});
export type PoseName = keyof typeof POSES;

export interface Place {
  x: number;
  y?: number;
  z: number;
}
interface Goal extends Place {
  style: PoseName;
  done: () => void;
}
interface Leap {
  from: Required<Place>;
  to: Required<Place>;
  high: number;
  time: number;
  t: number;
  done: () => void;
}
const ease = (from: number, to: number, rate: number, dt: number): number => from + (to - from) * (1 - Math.exp(-rate * dt));
const near = (a: number): number => Math.atan2(sin(a), cos(a));
const LOOSE: readonly PoseName[] = ["idle", "hold", "dribble"];

export class Actor {
  y = 0;
  yaw = 0;
  act: PoseName = "idle";
  /** What this one does when nothing special happens. */
  base: PoseName = "idle";
  /** A fixed direction, or a partner to face. Without both, the audience. */
  turn: number | null = null;
  face: Actor | null = null;
  watch: Place | null = null;
  goal: Goal | null = null;
  leap: Leap | null = null;
  pace = 4.6;
  clock = Math.random() * 9;
  /** Part of a scene right now, so small habits stop. */
  claimed = false;
  gone = false;
  person: Person | null = null;
  spot: readonly [x: number, z: number] | null = null;
  ball: Ball | null = null;
  cup: THREE.Object3D | null = null;
  desk: THREE.Object3D | null = null;
  words: { text: string; until: number } | null = null;
  nextStroll = 0;
  now = { ...STAND, arms: [[0, 0.22], [0, 0.22]] as [[number, number], [number, number]], legs: [0, 0] as [number, number] };
  private blink = 2 + Math.random() * 3;
  private readonly tall: number;

  constructor(public rig: Rig, public x: number, public z: number, base: PoseName = "idle", turn: number | null = null) {
    this.act = this.base = base;
    this.turn = turn;
    this.tall = rig.root.scale.y;
    rig.root.position.set(x, 0, z);
  }

  update(dt: number): void {
    this.clock += dt;
    let act = this.act;
    if (this.goal) {
      const { x, z, style, done } = this.goal;
      const [dx, dz] = [x - this.x, z - this.z];
      const left = Math.hypot(dx, dz);
      const step = this.pace * dt;
      if (left <= step) {
        this.x = x;
        this.z = z;
        this.goal = null;
        done();
      } else {
        this.x += (dx / left) * step;
        this.z += (dz / left) * step;
        this.yaw += near(Math.atan2(dx, dz) - this.yaw) * (1 - Math.exp(-14 * dt));
        act = style;
      }
    } else {
      // Like actors on a stage, they never turn their back to the audience.
      const to = this.turn ?? (this.face ? max(-1.2, Math.min(1.2, Math.atan2(this.face.x - this.x, this.face.z - this.z))) : -this.x * 0.028);
      this.yaw += near(to - this.yaw) * (1 - Math.exp(-9 * dt));
    }
    if (this.leap) {
      const a = this.leap;
      a.t = Math.min(1, a.t + dt / a.time);
      this.x = a.from.x + (a.to.x - a.from.x) * a.t;
      this.z = a.from.z + (a.to.z - a.from.z) * a.t;
      this.y = a.from.y + (a.to.y - a.from.y) * a.t + a.high * 4 * a.t * (1 - a.t);
      if (a.t === 1) {
        this.leap = null;
        a.done();
      }
    }
    this.pose(act, dt);
  }

  private pose(act: PoseName, dt: number): void {
    const p: Pose = { ...STAND, ...POSES[act](this.clock) };
    const n = this.now;
    for (const k of ["y", "lean", "roll", "twist", "nod", "tilt", "flat", "squash"] as const) n[k] = ease(n[k], p[k], p.sharp, dt);
    for (const i of [0, 1] as const) {
      n.legs[i] = ease(n.legs[i], p.legs[i], p.sharp, dt);
      for (const j of [0, 1] as const) n.arms[i][j] = ease(n.arms[i][j], p.arms[i][j], p.sharp, dt);
    }
    const target = this.watch && (act === this.base || LOOSE.includes(act)) ? this.watch : null;
    n.look = ease(n.look, target ? max(-0.75, Math.min(0.75, near(Math.atan2(target.x - this.x, target.z - this.z) - this.yaw))) : p.look, 7, dt);
    const { root, body, head, legs, arms, eyes } = this.rig;
    root.position.set(this.x, this.y + n.y, this.z);
    root.scale.y = this.tall * (1 - n.squash);
    root.rotation.set(n.flat, this.yaw, 0, "YXZ");
    body.rotation.set(n.lean, n.twist, n.roll);
    head.rotation.set(n.nod, n.look, n.tilt);
    for (const i of [0, 1] as const) {
      arms[i].rotation.set(n.arms[i][0], 0, (i ? 1 : -1) * n.arms[i][1]);
      legs[i].rotation.x = n.legs[i];
    }
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 2 + Math.random() * 3.5;
    const shut = this.blink < 0 || act === "nap" ? 0.12 : 1;
    for (const e of eyes) e.scale.y = ease(e.scale.y, shut, 40, dt);
  }

  /** Where the hands are, for the ball. */
  hands(out: THREE.Vector3): THREE.Vector3 {
    const { arms, root } = this.rig;
    root.updateWorldMatrix(true, true);
    // The dunk uses the arm that the audience sees.
    if (this.act === "windup" || this.act === "slam") return arms[0].localToWorld(out.set(0, -0.82, 0.06));
    arms[1].localToWorld(out.set(0, -0.78, 0.16));
    const [l, r] = this.now.arms;
    // One raised hand carries the ball alone, otherwise it sits between both.
    return r[1] > 1 || abs(l[1] - r[1]) > 0.5 ? out : out.add(arms[0].localToWorld(new THREE.Vector3(0, -0.78, 0.16))).multiplyScalar(0.5);
  }

  /** Ends the current way at its end. */
  arrive(): void {
    const { goal, leap } = this;
    this.goal = this.leap = null;
    if (goal) Object.assign(this, { x: goal.x, z: goal.z });
    if (leap) Object.assign(this, leap.to);
    goal?.done();
    leap?.done();
  }
}
