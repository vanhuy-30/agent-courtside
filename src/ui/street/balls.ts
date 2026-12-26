/** Balls: carried, bounced, passed along a curve, or free under gravity. */
import * as THREE from "three";
import { RIM } from "./block.ts";
import type { Actor } from "./cast.ts";
import { makeBall } from "./people.ts";

const GRAVITY = 13.5;
const FLOOR = 0.38;

interface Flight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  time: number;
  high: number;
  done: () => void;
}
export interface Ball {
  mesh: THREE.Mesh;
  owner: Actor | null;
  at: THREE.Vector3;
  speed: THREE.Vector3;
  flight: Flight | null;
  free: boolean;
  onScore: (() => void) | null;
}

export function makeBalls(scene: THREE.Scene, still: () => boolean) {
  const all = new Set<Ball>();
  const v = new THREE.Vector3();

  const letGo = (b: Ball): void => {
    if (b.owner) b.owner.ball = null;
    b.owner = null;
  };
  function remove(b: Ball): void {
    letGo(b);
    scene.remove(b.mesh);
    b.mesh.geometry.dispose();
    all.delete(b);
    b.flight?.done();
    b.flight = null;
  }
  function give(b: Ball, to: Actor): void {
    letGo(b);
    if (to.ball && to.ball !== b) remove(to.ball);
    b.owner = to;
    b.free = false;
    to.ball = b;
  }
  function add(owner: Actor): Ball {
    const b: Ball = { mesh: makeBall(), owner: null, at: new THREE.Vector3(owner.x, FLOOR, owner.z), speed: new THREE.Vector3(), flight: null, free: false, onScore: null };
    scene.add(b.mesh);
    all.add(b);
    give(b, owner);
    return b;
  }
  function fly(b: Ball, to: THREE.Vector3, time: number, high: number): Promise<void> {
    letGo(b);
    b.free = false;
    b.flight?.done();
    b.flight = null;
    if (still() || !all.has(b)) {
      b.at.copy(to);
      return Promise.resolve();
    }
    return new Promise((done) => (b.flight = { from: b.at.clone(), to, t: 0, time, high, done }));
  }
  async function pass(b: Ball, to: Actor, time = 0.55, high = 0.9): Promise<void> {
    await fly(b, to.hands(new THREE.Vector3()), time, high);
    if (!to.gone && all.has(b)) give(b, to);
  }
  /** Lets go of the ball with this speed. */
  function drop(b: Ball, at: THREE.Vector3, speed: THREE.Vector3): void {
    letGo(b);
    b.at.copy(at);
    b.speed.copy(speed);
    b.free = true;
  }
  /** Throws a ball so that gravity alone brings it to `goal` after `time` seconds. */
  const shoot = (b: Ball, goal: THREE.Vector3, time: number): void => drop(b, b.at, v.copy(goal).sub(b.at).divideScalar(time).add(new THREE.Vector3(0, (GRAVITY * time) / 2, 0)));

  function fall(b: Ball, dt: number): void {
    const { at, speed } = b;
    const steps = Math.ceil(dt / 0.006) || 1;
    const h = dt / steps;
    for (let i = 0; i < steps; i += 1) {
      const above = at.y >= RIM.y;
      speed.y -= GRAVITY * h;
      at.addScaledVector(speed, h);
      const inside = Math.hypot(at.x - RIM.x, at.z - RIM.z) < 0.42;
      if (inside && at.y < RIM.y + 0.1 && at.y > RIM.y - 0.95 && speed.y < 0) {
        // The net slows the ball down.
        const k = Math.exp(-9 * h);
        speed.x *= k;
        speed.z *= k;
        speed.y += (-3.6 - speed.y) * (1 - Math.exp(-7 * h));
      }
      if (above && at.y < RIM.y && inside) {
        const { onScore } = b;
        b.onScore = null;
        onScore?.();
      }
      if (at.y < FLOOR) {
        at.y = FLOOR;
        const bounce = speed.y < -0.9;
        const k = bounce ? 0.86 : Math.exp(-0.8 * h);
        speed.set(speed.x * k, bounce ? speed.y * -0.74 : 0, speed.z * k);
      }
      if (at.x > 11.3 && speed.x > 0) speed.x *= -0.5;
    }
  }
  function follow(b: Ball, a: Actor): void {
    const beat = a.goal?.style === "drive" ? 10 : 8;
    const [s, c] = [Math.sin(a.yaw), Math.cos(a.yaw)];
    if (!a.leap && (a.goal ? a.goal.style === "drive" || a.goal.style === "bring" : a.act === "dribble")) b.at.set(a.x + c * 0.5 + s * 0.52, FLOOR + 0.36 * (1 + Math.cos(a.clock * beat)), a.z - s * 0.5 + c * 0.52);
    else if (a.act === "flex") b.at.set(a.x + 0.75, FLOOR, a.z + 0.35);
    else a.hands(b.at);
  }

  function move(dt: number): void {
    for (const b of all) {
      v.copy(b.at);
      if (b.flight) {
        const f = b.flight;
        f.t = Math.min(1, f.t + dt / f.time);
        b.at.lerpVectors(f.from, f.to, f.t);
        b.at.y += f.high * 4 * f.t * (1 - f.t);
        if (f.t === 1) {
          b.flight = null;
          f.done();
        }
      } else if (b.free) fall(b, dt);
      else if (b.owner) follow(b, b.owner);
      b.mesh.position.copy(b.at);
      // A shot spins backwards, a rolling ball forwards.
      b.mesh.rotation.z -= b.free && b.at.y > 0.5 ? -dt * 9 : (b.at.x - v.x) * 3;
      b.mesh.rotation.x += (b.at.z - v.z) * 3 + (b.flight ? dt * 7 : 0);
    }
  }
  /** Ends every flight, and counts every shot that is on its way. */
  function finish(): void {
    for (const b of [...all]) {
      const { flight, onScore } = b;
      b.flight = b.onScore = null;
      if (flight) {
        b.at.copy(flight.to);
        flight.done();
      }
      onScore?.();
    }
  }
  /** The ball inside the net, for the cords. */
  const inNet = (): Ball | undefined => [...all].find((b) => b.free && Math.hypot(b.at.x - RIM.x, b.at.z - RIM.z) < 1);
  return { all, add, remove, give, letGo, fly, pass, drop, shoot, move, finish, inNet };
}
