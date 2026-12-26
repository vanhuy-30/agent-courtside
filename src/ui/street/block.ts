/** The neighbourhood around the court: one house for each project, a training corner, a tea stall and the court. */
import * as THREE from "three";
import type { PoseName } from "./cast.ts";
import { at, ball, both, box, cone, drawn, FONT, fuse, group, isMesh, mesh, nth, paint, ring, sign, size, tube, turn, wire, type Brush } from "./kit.ts";
import { makeChick } from "./people.ts";

export const RIM = new THREE.Vector3(9.7, 3.9, 4.4);
export const houseX = (i: number): number => (i - 2.5) * 4.75;
const WALL = -6.2; // The front of every house.
const LEAF = ["#5d9a4a", "#4c8a45", "#77ab4f", "#69a052"];
const TREAD = "#5e6d6a";

export function motorbike(color: string): THREE.Group {
  const wheel = (x: number): THREE.Group => group(at(ring(0.3, 0.075, "#23272a"), x, 0.37, 0), at(turn(tube(0.09, 0.09, 0.1, "#c3ced2", 10), Math.PI / 2), x, 0.37, 0));
  return group(wheel(-0.68), wheel(0.68), at(box(0.8, 0.3, 0.3, color, 0.12), -0.38, 0.72, 0), at(box(0.85, 0.14, 0.32, "#2a211c", 0.06), -0.34, 0.94, 0), at(turn(box(0.12, 0.72, 0.5, "#fff6e6", 0.05), 0, 0, 0.34), 0.4, 0.72, 0), at(box(0.6, 0.12, 0.22, color, 0.05), 0.05, 0.47, 0), at(turn(tube(0.05, 0.05, 0.8, "#8f9aa0", 8), 0, 0, 0.36), 0.56, 0.74, 0), at(turn(tube(0.03, 0.03, 0.62, "#23272a", 8), Math.PI / 2), 0.42, 1.14, 0), at(size(ball(0.13, color, 12), 0.9, 1, 1.1), 0.5, 1.08, 0), at(ball(0.07, "#fff3c9", 8), 0.6, 1.08, 0), at(turn(tube(0.05, 0.05, 0.6, "#c3ced2", 8), 0, 0, Math.PI / 2), -0.6, 0.33, 0.2));
}

/** After work: where to go, which way to look, and what to do there. */
export interface RestSpot {
  at: readonly [x: number, z: number];
  act: PoseName;
  turn: number;
}
export const REST: readonly RestSpot[] = [
  { at: [-11.0, 4.35], act: "pullup", turn: 0.12 },
  { at: [-7.75, 5.45], act: "press", turn: 1.05 },
  { at: [-6.9, 2.5], act: "punch", turn: -0.95 },
  { at: [-1.15, 4.7], act: "tea", turn: -0.55 },
  { at: [-4.9, 4.75], act: "tea", turn: 0.6 },
  { at: [-3.9, 7.15], act: "hop", turn: 0.9 },
];
export const TEA = [-3.0, 3.0] as const;
export const COACH = [0.75, 5.9] as const;

const flat = (w: number, d: number, draw: (g: Brush, w: number, h: number, unit: number) => void, px = 60, more: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh => {
  const material = drawn(Math.round(w * px), Math.round(d * px), (g, W, H) => draw(g, W, H, px), { roughness: 0.95, ...more });
  const m = turn(mesh(new THREE.PlaneGeometry(w, d), material), -Math.PI / 2);
  m.castShadow = false;
  return m;
};
let seed = 11;
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;

function pot(x: number, y: number, z: number, k = 1, flower?: string): THREE.Group {
  const g = group(at(tube(0.17, 0.12, 0.26, "#b8623c", 10), 0, 0.13, 0));
  for (let i = 0; i < 6; i += 1) g.add(at(mesh(new THREE.IcosahedronGeometry(0.14 + (i % 3) * 0.03, 1), i % 2 && flower ? flower : nth(LEAF, i % 3)), Math.cos(i * 2.4) * 0.14, 0.38 + (i % 3) * 0.1, Math.sin(i * 2.4) * 0.14));
  return size(at(g, x, y, z), k);
}
function tree(x: number, z: number, k = 1): THREE.Group {
  const g = group(at(turn(tube(0.15, 0.27, 2.2, "#7a5637", 10), 0, 0, 0.05), 0, 1.1, 0), at(turn(tube(0.08, 0.12, 1.1, "#7a5637", 8), 0, 0, -0.8), 0.4, 2.1, 0));
  ([[0, 3.1, 0, 1.15], [0.85, 2.7, 0.3, 0.85], [-0.8, 2.75, 0.15, 0.9], [0.2, 2.6, 0.8, 0.8], [0.1, 3.95, -0.1, 0.8], [-0.5, 3.6, 0.45, 0.65], [0.7, 3.5, 0.35, 0.6]] as const).forEach(([a, b, c, r], i) => g.add(at(mesh(new THREE.IcosahedronGeometry(r, 2), nth(LEAF, i)), a, b, c)));
  return size(at(g, x, 0, z), k);
}
export const makeStool = (c = "#d8372b"): THREE.Group => group(at(tube(0.27, 0.3, 0.07, c, 14), 0, 0.46, 0), ...[0, 1, 2, 3].map((i) => { const a = i * 1.571 + 0.785; return at(turn(box(0.075, 0.46, 0.075, c, 0.01), Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15), Math.cos(a) * 0.23, 0.23, Math.sin(a) * 0.23); }));

const glass = paint("#a9d3de", { roughness: 0.3 });
interface HouseLook {
  floors: number;
  wall: string;
  trim: string;
  roof: "tile" | "flat";
  tank?: boolean;
}
/** A tube house: narrow, tall, never the same as its neighbour. With `name` its shop is open. */
function house({ x, z = 0, w = 4.6, floors, wall, trim, roof, tank = false, name, accent = trim }: HouseLook & { x: number; z?: number; w?: number; name?: string; accent?: string }): THREE.Group {
  const [G, H] = [3.05, 2.3] as const;
  const g = new THREE.Group();
  if (name) {
    const inside = `#${new THREE.Color(wall).lerp(new THREE.Color("#6d4a2c"), 0.42).getHexString()}`;
    g.add(...[-1, 1].map((s) => at(box(0.42, G, 3.4, wall, 0.02), s * (w / 2 - 0.21), G / 2, -1.7)), at(box(w, G, 0.2, inside, 0), 0, G / 2, -2.6), at(box(w, 0.42, 3.4, wall, 0.02), 0, G - 0.21, -1.7), at(box(w - 0.4, 0.08, 3.2, "#a98a66", 0), 0, 0.07, -1.5));
    // Shelves full of things, so the open door has something to show.
    for (const y of [0.75, 1.4, 2.05]) {
      g.add(at(box(w - 1.1, 0.07, 0.42, "#8a5c34", 0.01), 0, y, -2.25));
      for (let k = 0, px = -w / 2 + 0.75; px < w / 2 - 0.75; k += 1) { const bw = 0.16 + rnd() * 0.22; const bh = 0.2 + rnd() * 0.3; g.add(at(box(bw, bh, 0.26, nth([accent, "#f0c26a", "#fff3dc", "#d9694a", "#7fb0a2", "#c9b6de"], Math.floor(rnd() * 6)), 0.02), px + bw / 2, y + bh / 2 + 0.03, -2.2)); px += bw + 0.05 + (k % 4 === 3 ? 0.2 : 0); }
    }
    for (let i = 0; i < 9; i += 1) g.add(at(turn(box((w * 0.98) / 9, 0.05, 1.45, i % 2 ? "#fff6e6" : accent, 0.01), 0.38), ((i - 4) * w * 0.98) / 9, 2.62, 0.62), at(box((w * 0.98) / 9, 0.2, 0.05, i % 2 ? "#fff6e6" : accent, 0.02), ((i - 4) * w * 0.98) / 9, 2.27, 1.3));
    g.add(at(box(w * 0.94, 0.92, 0.14, "#fff6e6", 0.04), 0, 3.5, 0.62), at(sign(w * 0.9, 0.8, name, accent, "#fff6e6", 0.78), 0, 3.5, 0.7));
  } else g.add(at(box(w, G, 3.4, wall, 0.03), 0, G / 2, -1.7), at(box(w * 0.8, 2.2, 0.1, "#7d8b88", 0.02), 0, 1.15, 0.02), ...[0, 1, 2, 3, 4, 5].map((i) => at(box(w * 0.8, 0.03, 0.05, TREAD, 0), 0, 0.3 + i * 0.34, 0.09)));
  g.add(at(box(w, (floors - 1) * H, 3.4, wall, 0.03), 0, G + ((floors - 1) * H) / 2, -1.7));
  for (let f = 1; f < floors; f += 1) {
    const y = G + (f - 1) * H;
    const deep = f === 1 && name ? 0.5 : 0.95;
    g.add(at(box(w + 0.12, 0.13, deep, trim, 0.03), 0, y + 0.08, deep / 2 - 0.1));
    for (const s of [-1, 1]) {
      const wx = s * w * 0.235; const wy = y + (f === 1 && name ? 1.42 : 1.18);
      g.add(at(box(0.98, 1.36, 0.08, "#fff6e6", 0.02), wx, wy, 0.02), at(mesh(new THREE.BoxGeometry(0.8, 1.18, 0.05), glass), wx, wy, 0.06), at(box(0.05, 1.18, 0.05, "#fff6e6", 0), wx, wy, 0.09), at(box(0.8, 0.05, 0.05, "#fff6e6", 0), wx, wy + 0.18, 0.09));
      for (const e of [-1, 1]) g.add(at(turn(box(0.4, 1.28, 0.05, trim, 0.01), 0, e * 0.5, 0), wx + e * 0.68, wy, 0.13));
    }
    if (f > 1 || !name) {
      g.add(at(box(w + 0.08, 0.06, 0.06, "#39423f", 0), 0, y + 0.8, 0.8));
      const n = Math.round(w * 3); for (let i = 0; i <= n; i += 1) g.add(at(box(0.04, 0.68, 0.04, "#39423f", 0), -w / 2 + (i * w) / n, y + 0.46, 0.8));
      g.add(pot(-w * 0.4, y + 0.14, 0.55, 1.05, "#d9477a"), pot(w * 0.4, y + 0.14, 0.55, 0.95, "#f0a63a"), pot(0, y + 0.14, 0.55, 0.8));
    } else g.add(pot(-w * 0.43, y + 0.98, 0.45, 0.8, "#d9477a"), pot(w * 0.43, y + 0.98, 0.45, 0.8, "#f0a63a"));
  }
  const top = G + (floors - 1) * H;
  if (roof === "tile") {
    const shape = new THREE.Shape(([[-w / 2 - 0.25, 0], [w / 2 + 0.25, 0], [0, 1.35]] as const).map(([a, b]) => new THREE.Vector2(a, b)));
    g.add(at(mesh(new THREE.ExtrudeGeometry(shape, { depth: 3.9, bevelEnabled: false }), "#b9502f"), 0, top, -3.5));
    for (const s of [-1, 1]) for (let i = 1; i < 7; i += 1) g.add(at(turn(box(0.05, 0.05, 3.92, "#a34426", 0), 0, 0, 0), s * (w / 2 + 0.25) * (1 - i / 7), top + (1.35 * i) / 7 + 0.02, -1.54));
    g.add(at(mesh(new THREE.CircleGeometry(0.24, 20), paint("#fff6e6")), 0, top + 0.5, 0.41));
  } else {
    g.add(at(box(w + 0.18, 0.4, 3.6, trim, 0.03), 0, top + 0.12, -1.7));
    // A clothes line on the flat roof.
    if (name) { g.add(...[-1, 1].map((s) => at(tube(0.03, 0.03, 1.1, TREAD, 6), s * w * 0.38, top + 0.8, -0.4)), at(turn(tube(0.012, 0.012, w * 0.76, "#23272a", 5), 0, 0, Math.PI / 2), 0, top + 1.26, -0.4)); ["#fff6e6", "#d9694a", "#8fb3d9", "#f0c26a", "#fff6e6"].forEach((c, i) => g.add(at(box(0.46, 0.5 + (i % 2) * 0.16, 0.03, c, 0.01), (i - 2) * 0.62, top + 0.98 - (i % 2) * 0.08, -0.4))); }
  }
  if (tank) g.add(at(turn(tube(0.52, 0.52, 1.45, paint("#c9d2d4"), 20), 0, 0, Math.PI / 2), w * 0.16, top + 1.02, -1.9), at(box(1, 0.4, 0.7, TREAD, 0.02), w * 0.16, top + 0.4, -1.9));
  return at(g, x, 0, WALL + z);
}

function court(): THREE.Group {
  const [x0, x1, z0, z1] = [1.6, 11.5, 1.35, 7.75] as const;
  const [w, d] = [x1 - x0, z1 - z0] as const;
  const top = flat(w, d, (g, W, H, u) => {
    const px = (x: number): number => (x - x0) * u; const pz = (z: number): number => (z - z0) * u;
    const rows = 14;
    for (let i = 0; i < rows; i += 1) { for (let j = 0; j < 9; j += 1) { g.fillStyle = nth(["#e6c08a", "#dfb67c", "#e2bb83", "#e9c591"], i * 7 + j * 3); g.fillRect(((j - (i % 2) / 2) * W) / 8, (i * H) / rows, W / 8 + 1, H / rows + 1); } }
    g.strokeStyle = "rgba(90,55,20,.16)"; g.lineWidth = 2;
    for (let i = 0; i <= rows; i += 1) { g.beginPath(); g.moveTo(0, (i * H) / rows); g.lineTo(W, (i * H) / rows); g.stroke(); }
    const { x: rx, z: rz } = RIM;
    g.fillStyle = "#1d5b50"; g.fillRect(px(7), pz(rz - 1.5), W, 3 * u);
    g.strokeStyle = "#fffaf0"; g.lineWidth = 8;
    g.strokeRect(px(7), pz(rz - 1.5), W, 3 * u);
    g.beginPath(); g.arc(px(7), pz(rz), 1.15 * u, Math.PI / 2, -Math.PI / 2); g.stroke();
    g.beginPath(); g.moveTo(W, pz(rz - 2.85)); g.lineTo(px(rx - 0.6), pz(rz - 2.85)); g.ellipse(px(rx - 0.6), pz(rz), 4.6 * u, 2.85 * u, 0, -Math.PI / 2, Math.PI / 2, true); g.lineTo(W, pz(rz + 2.85)); g.stroke();
    g.beginPath(); g.arc(0, pz(rz), 1.3 * u, -Math.PI / 2, Math.PI / 2); g.stroke();
    g.strokeRect(5, 5, W - 10, H - 10);
  }, 110);
  return group(at(box(w + 0.5, 0.16, d + 0.5, "#8e9a94", 0.04), (x0 + x1) / 2, 0.02, (z0 + z1) / 2), at(top, (x0 + x1) / 2, 0.108, (z0 + z1) / 2));
}

/** A net of cords that really hangs, swings and stretches around the ball. */
interface Net {
  cords: THREE.InstancedMesh;
  update: (dt: number, sag: number, orb: THREE.Vector3 | null) => void;
}
function makeNet(): Net {
  const [N, ROWS, R] = [12, 5, 0.46] as const;
  const point = (j: number, i: number): THREE.Vector3 => { const a = ((i + j / 2) / N) * Math.PI * 2; const r = R * (1 - (j / ROWS) * 0.5); return new THREE.Vector3(Math.cos(a) * r, -j * 0.17, Math.sin(a) * r); };
  const knots = Array.from({ length: (ROWS + 1) * N }, (_, i) => { const home = point(Math.floor(i / N), i % N); return { home, now: home.clone(), before: home.clone(), fixed: i < N }; });
  const links = Array.from({ length: ROWS * N }, (_, i) => [i, i - (i % N) + ((i + N - 1) % N)].map((k) => { const [a, b] = [nth(knots, i), nth(knots, k + N)]; return { a, b, rest: a.home.distanceTo(b.home) }; })).flat();
  const cords = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 5), paint("#fffaf0"), links.length);
  cords.castShadow = true; cords.frustumCulled = false;
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const mid = new THREE.Vector3(); const dir = new THREE.Vector3(); const up = new THREE.Vector3(0, 1, 0);
  /** `sag` is how far the front of the rim bends down, `orb` the ball in the space of the net. */
  const update: Net["update"] = (dt, sag, orb) => {
    const steps = Math.min(6, Math.max(1, Math.ceil(dt / 0.008))); const h = dt / steps;
    for (let n = 0; n < steps; n += 1) {
      for (const { home, now: p, before, fixed } of knots) {
        if (fixed) { p.set(home.x, (home.x - 0.88) * sag, home.z); continue; }
        dir.copy(p).sub(before).multiplyScalar(0.978); before.copy(p); p.add(dir);
        p.y -= 9 * h * h; p.x += (home.x - p.x) * 26 * h * h; p.z += (home.z - p.z) * 26 * h * h; p.y += (home.y - p.y) * 14 * h * h;
        if (orb) { dir.copy(p).sub(orb); const far = dir.length(); if (far < 0.315 && far > 0.001) p.addScaledVector(dir, (0.315 - far) / far); }
      }
      for (let r = 0; r < 4; r += 1) for (const { a, b, rest } of links) { dir.copy(b.now).sub(a.now); const far = dir.length() || 1; const off = (far - rest) / far; if (a.fixed) b.now.addScaledVector(dir, -off); else { a.now.addScaledVector(dir, off / 2); b.now.addScaledVector(dir, -off / 2); } }
    }
    links.forEach(({ a, b }, i) => { dir.copy(b.now).sub(a.now); const far = dir.length(); mid.copy(a.now).addScaledVector(dir, 0.5); cords.setMatrixAt(i, m.compose(mid, q.setFromUnitVectors(up, dir.divideScalar(far || 1)), s.set(1, far, 1))); });
    cords.instanceMatrix.needsUpdate = true;
  };
  update(0.016, 0, null);
  return { cords, update };
}
function hoop() {
  const still = group(at(tube(0.18, 0.21, 3.6, "#2c5a50", 18), 12.15, 1.8, RIM.z), wire([[12.15, 3.5, RIM.z], [11.75, 4.5, RIM.z], [10.75, 4.65, RIM.z]], 0.12, "#2c5a50"), wire([[12.15, 2.7, RIM.z], [11.6, 3.7, RIM.z], [10.75, 4.05, RIM.z]], 0.08, "#2c5a50"), at(box(0.68, 1.55, 0.68, "#f0733c", 0.14), 12.15, 0.8, RIM.z));
  fuse(still);
  const frame = (h: number, d: number, y: number, z: number): THREE.Mesh => at(box(0.13, h, d, "#c5341f", 0.02), 0, y, z);
  const pane = mesh(new THREE.BoxGeometry(0.08, 1.7, 2.6), new THREE.MeshStandardMaterial({ color: "#fbfdfb", roughness: 0.25 }));
  const board = group(pane, frame(0.12, 2.7, 0.88, 0), frame(0.12, 2.7, -0.88, 0), frame(1.86, 0.12, 0, -1.31), frame(1.86, 0.12, 0, 1.31), frame(0.08, 0.95, 0.22, 0), frame(0.08, 0.95, -0.46, 0), frame(0.75, 0.08, -0.12, -0.46), frame(0.75, 0.08, -0.12, 0.46));
  at(board, 10.62, 4.45, RIM.z);
  const net = makeNet();
  // The rim bends around the place where it is bolted to the board.
  const iron = group(at(box(0.36, 0.1, 0.42, "#f0733c", 0.03), -0.2, 0, 0), at(turn(ring(0.49, 0.045, paint("#f0733c", { roughness: 0.4 })), Math.PI / 2), RIM.x - 10.58, 0, 0));
  at(iron, 10.58, RIM.y, RIM.z);
  net.cords.position.copy(RIM);
  return { object: group(still, board, iron, net.cords), board, iron, net };
}

function trainingCorner(title: string): THREE.Group {
  const g = group(at(box(6.5, 0.1, 4.9, "#43605c", 0.04), -8.8, 0.03, 4.15));
  const text = flat(5.4, 1, (c, w, h) => { c.font = `700 ${h * 0.82}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "rgba(255,246,230,.82)"; c.fillText(title, w / 2, h * 0.54, w * 0.96); }, 90, { transparent: true });
  g.add(at(text, -8.8, 0.088, 6.1));
  // Pull-up bar
  g.add(...[-1, 1].map((s) => at(tube(0.075, 0.095, 3.55, "#e0a83c", 12), -11.0 + s * 1.15, 1.77, 4.2)), at(turn(tube(0.05, 0.05, 2.5, "#8f9aa0", 10), 0, 0, Math.PI / 2), -11.0, 3.42, 4.2));
  // Bench for the barbell: it points the way the person lies.
  g.add(at(turn(group(at(box(0.62, 0.16, 2.1, "#c5341f", 0.06), 0, 0.58, -0.95), ...[-0.2, -1.7].map((z) => at(box(0.5, 0.52, 0.12, "#39423f", 0.02), 0, 0.27, z)), ...[-1, 1].map((s) => at(tube(0.045, 0.045, 1.35, "#8f9aa0", 8), s * 0.62, 0.68, -1.75))), 0, 1.05, 0), -7.75, 0.08, 5.45));
  // Frame of the punching bag
  g.add(at(tube(0.075, 0.095, 3.7, "#39423f", 12), -8.5, 1.85, 1.95), at(turn(tube(0.055, 0.055, 1.3, "#39423f", 10), 0, 0, Math.PI / 2), -7.98, 3.62, 1.95), wire([[-8.5, 2.9, 1.95], [-8.25, 3.35, 1.95], [-7.8, 3.6, 1.95]], 0.035, "#39423f", 8));
  // Dumbbells
  for (const [x, z, c, r] of [[-11.3, 2.3, "#c5341f", 0.4], [-10.6, 2.5, "#2460b4", -0.3], [-9.9, 2.25, "#e0a83c", 0.9]] as const) g.add(at(turn(group(turn(tube(0.045, 0.045, 0.5, "#c3ced2", 8), 0, 0, Math.PI / 2), ...[-1, 1].map((s) => at(turn(tube(0.16, 0.16, 0.18, c, 10), 0, 0, Math.PI / 2), s * 0.24, 0, 0))), 0, r, 0), x, 0.24, z));
  return g;
}
export const makeBarbell = (): THREE.Group => fuse(group(turn(tube(0.04, 0.04, 2.5, "#c3ced2", 10), 0, 0, Math.PI / 2), ...[-1, 1].flatMap((s) => [at(turn(tube(0.4, 0.4, 0.13, "#2460b4", 24), 0, 0, Math.PI / 2), s * 0.98, 0, 0), at(turn(tube(0.3, 0.3, 0.12, "#e0a83c", 24), 0, 0, Math.PI / 2), s * 1.12, 0, 0)])));
export const makeBag = (): THREE.Group => fuse(group(at(tube(0.02, 0.02, 0.5, "#8f9aa0", 6), 0, -0.25, 0), at(tube(0.33, 0.33, 1.5, "#a33324", 20), 0, -1.25, 0), at(size(ball(0.33, "#8a2a1e", 18), 1, 0.3, 1), 0, -0.5, 0), at(size(ball(0.33, "#8a2a1e", 18), 1, 0.3, 1), 0, -2, 0), at(tube(0.336, 0.336, 0.13, "#fff6e6", 20), 0, -1.05, 0)));

function teaStall(title: string): THREE.Group {
  const [x, z] = TEA;
  const g = group(at(box(2.3, 0.78, 0.8, "#2c7a6b", 0.04), 0, 0.44, 0.75), at(box(2.5, 0.09, 1, "#e6c08a", 0.03), 0, 0.88, 0.75), at(sign(1.7, 0.5, title, "#fff6e6", "#c5341f", 0.8), 0, 0.46, 1.16));
  // Kettle, glasses, jars of sweets
  g.add(at(size(ball(0.24, "#c9d2d4", 18), 1, 0.85, 1), -0.85, 1.12, 0.7), at(tube(0.1, 0.13, 0.1, "#c9d2d4", 12), -0.85, 1.34, 0.7), wire([[-0.65, 1.08, 0.75], [-0.48, 1.18, 0.8], [-0.44, 1.3, 0.8]], 0.035, "#c9d2d4", 8), at(turn(ring(0.19, 0.022, "#39423f", Math.PI), 0, 0, 0), -0.85, 1.3, 0.7));
  for (let i = 0; i < 4; i += 1) g.add(at(tube(0.075, 0.06, 0.2, "#d9a04a", 10), -0.2 + i * 0.2, 1.03, 0.95));
  for (const [dx, c] of [[0.55, "#d9477a"], [0.95, "#f0c26a"]] as const) g.add(at(tube(0.15, 0.15, 0.34, c, 14), dx, 1.1, 0.62), at(tube(0.16, 0.16, 0.06, "#c5341f", 14), dx, 1.3, 0.62));
  return at(g, x, 0, z);
}

/** `null` is a house that nobody uses. Names and colours come from the projects. */
export type Tenant = { name: string; color: string } | null;
export interface Signs {
  gym: string;
  tea: string;
}

export function makeBlock(tenants: readonly Tenant[], signs: Signs) {
  const root = new THREE.Group();
  // ---- Ground ----
  root.add(at(turn(mesh(new THREE.PlaneGeometry(130, 90), "#a3ad9b"), -Math.PI / 2), 0, -0.03, 0));
  const tiles = (w: number, d: number, a: string, b: string, line: string, n: number): THREE.Mesh => flat(w, d, (g, W, H) => { const s = H / n; for (let i = 0; i * s < W; i += 1) for (let j = 0; j < n; j += 1) { g.fillStyle = (i * 5 + j * 3) % 7 < 3 ? a : b; g.fillRect(i * s, j * s, s + 1, s + 1); } g.strokeStyle = line; g.lineWidth = 2; for (let i = 0; i * s < W; i += 1) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, H); g.stroke(); } for (let j = 0; j <= n; j += 1) { g.beginPath(); g.moveTo(0, j * s); g.lineTo(W, j * s); g.stroke(); } }, 44);
  root.add(at(tiles(90, 4, "#d2c4a8", "#cabb9d", "rgba(110,90,60,.22)", 5), 0, 0.02, -4.35), at(tiles(90, 10, "#b4bba6", "#adb59f", "rgba(80,95,75,.16)", 8), 0, 0.012, 6.2));
  root.add(at(flat(90, 3.2, (g, W, H, u) => {
    g.fillStyle = "#77807f"; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,.035)"; for (let i = 0; i < 1600; i += 1) g.fillRect(rnd() * W, rnd() * H, 3, 2);
    g.fillStyle = "#e9e0c4"; for (let i = 0; i < 45; i += 1) if (Math.abs(i * 2 + 0.95 - 45) > 2.2) g.fillRect((i * 2 + 0.4) * u, H / 2 - 3, 1.1 * u, 6);
    for (let i = 0; i < 5; i += 1) g.fillRect(W / 2 - 1.2 * u, (0.22 + i * 0.6) * u, 2.4 * u, 0.32 * u);
  }, 44), 0, 0.016, -0.75));
  const still = new THREE.Group();
  still.add(at(box(90, 0.14, 0.24, "#c8c0ab", 0.03), 0, 0.03, -2.42), at(box(90, 0.14, 0.24, "#c8c0ab", 0.03), 0, 0.03, 0.92));
  // ---- Houses ----
  const looks: HouseLook[] = [
    { floors: 2, wall: "#cdbde0", trim: "#5b4590", roof: "tile" }, { floors: 3, wall: "#a9c7dd", trim: "#3b5b86", roof: "flat", tank: true }, { floors: 2, wall: "#b4d3bf", trim: "#2f6a55", roof: "tile" },
    { floors: 2, wall: "#f2d48a", trim: "#a06a2c", roof: "flat", tank: true }, { floors: 3, wall: "#efb9b0", trim: "#97485c", roof: "tile" }, { floors: 2, wall: "#f4e2c4", trim: "#a4452f", roof: "flat" },
  ];
  const north = new THREE.Group();
  tenants.forEach((p, i) => north.add(house({ x: houseX(i), ...nth(looks, i), ...(p ? { name: p.name.toUpperCase(), accent: p.color } : {}) })));
  for (const [x, floors, wall, trim, roof, tank] of [[-16.7, 3, "#a9cdbf", "#2c7a6b", "flat", true], [-21.4, 2, "#f0c1a4", "#8a4a5c", "tile"], [16.7, 3, "#a9cdbf", "#2f5f56", "tile"], [21.4, 2, "#e4dcc6", "#5a5f1b", "flat", true]] as [number, number, string, string, "tile" | "flat", boolean?][]) north.add(house({ x, floors, wall, trim, roof, tank }));
  for (let i = 0; i < 12; i += 1) north.add(house({ x: -25 + i * 4.6, z: -5.6 - (i % 2) * 0.8, w: 4.3, floors: 3 + ((i * 7) % 3), wall: nth(["#ddd1bb", "#cbd7d2", "#e0c6b6", "#d6d3bd"], i), trim: nth(["#8e9a94", "#a38d7a"], i), roof: i % 2 ? "tile" : "flat", tank: i % 3 === 0 }));
  // Between the houses: plants, parked bikes
  for (let i = 0; i < 7; i += 1) still.add(pot(-14.25 + i * 4.75, 0, -5.75, 1.7, nth(["#d9477a", "#f0a63a", "#fff3dc"], i)));
  const [left, right] = [new THREE.Group(), new THREE.Group()];
  for (const [x, z, k] of [[-13.6, 2.2, 1.25], [-14.6, 6.4, 1.35], [14.4, 1.9, 1.2], [14.2, 7.4, 1.35], [17.5, 4.6, 1.5], [-17.6, 3.6, 1.5]] as const) (x > 0 ? right : left).add(tree(x, z, k));
  for (let i = 0; i < 5; i += 1) still.add(pot(12.9, 0, 1.9 + i * 1.35, 1.45, nth(["#d9477a", "#f0a63a"], i)));
  // Power poles and their wires
  const power = new THREE.Group();
  for (const [x, s] of [[-14.2, 1], [14.3, -1]] as const) power.add(at(tube(0.13, 0.19, 9.2, "#9b968a", 10), x, 4.6, -2.75), at(box(1.7, 0.11, 0.11, "#6b6a62", 0.02), x, 8.1, -2.75), at(tube(0.3, 0.3, 0.8, "#7f8a8c", 12), x + s * 0.4, 7, -2.75));
  for (let i = 0; i < 3; i += 1) power.add(wire([[-24, 8.8, -2.9], [-14.7 + i * 0.5, 8.2, -2.75], [0, 7.25 - i * 0.17, -2.9], [13.8 + i * 0.5, 8.2, -2.75], [24, 8.8, -2.9]], 0.02, "#23272a", 40));
  still.add(trainingCorner(signs.gym), teaStall(signs.tea));
  for (const r of REST) if (r.act === "tea") still.add(at(makeStool(r.at[0] > -3 ? "#d8372b" : "#2f6fb0"), r.at[0], 0, r.at[1] - 0.05));
  still.add(turn(at(motorbike("#2f6f9f"), 10.6, 0.02, -3.3), 0, Math.PI - 0.15), turn(at(motorbike("#3f8a5f"), 12.9, 0.02, -3.2), 0, Math.PI - 0.3));
  fuse(still);
  root.add(still, court());
  // The other three sides of the neighbourhood. A side that stands before the camera sinks into the ground.
  const walls = ["#f0c1a4", "#a9cdbf", "#f2d48a", "#c9b6de", "#e4dcc6", "#a9c7dd"]; const trims = ["#8a4a5c", "#2c7a6b", "#a06a2c", "#5b4590", "#5a5f1b", "#3b5b86"];
  const line = (turned: number, places: readonly (readonly [x: number, look: number])[]): THREE.Group => { const g = new THREE.Group(); for (const [x, i] of places) g.add(house({ x, z: -12.8, floors: 2 + (i % 2), wall: nth(walls, i), trim: nth(trims, i), roof: i % 2 ? "flat" : "tile", tank: i % 3 === 1 })); g.rotation.y = turned; return group(g); };
  const south = line(Math.PI, Array.from({ length: 9 }, (_, i) => [(i - 4) * 4.7, i] as const));
  for (const [x, z, k] of [[-12.5, 14.6, 1.2], [-6.4, 15.4, 1], [0.6, 14.9, 1.25], [7.2, 15.5, 1.05], [13, 14.4, 1.25]] as const) south.add(tree(x, z, k));
  for (const x of [-9.4, -2.8, 4, 10.2]) south.add(at(group(at(box(2, 0.1, 0.55, "#a8703d", 0.03), 0, 0.5, 0), at(box(2, 0.5, 0.08, "#a8703d", 0.03), 0, 0.95, 0.28), ...[-0.8, 0.8].map((s) => at(box(0.1, 0.5, 0.5, "#39423f", 0.02), s, 0.25, 0))), x, 0, 13.4));
  const east = line(-Math.PI / 2, [[4.6, 2], [9.3, 5], [14, 0]]);
  const west = line(Math.PI / 2, [[-4.6, 4], [-9.3, 1], [-14, 3]]);
  root.add(at(flat(90, 7.4, (g, W, H, u) => { g.fillStyle = "#94ab74"; g.fillRect(0, 0, W, H); g.fillStyle = "rgba(70,100,50,.16)"; for (let i = 0; i < 2600; i += 1) g.fillRect(rnd() * W, rnd() * H, 2, 6); g.fillStyle = "#d2c4a8"; g.fillRect(0, 1.3 * u, W, 1.5 * u); }, 40), 0, 0.014, 14.9));
  type Side = readonly [side: THREE.Group, low: number, free: (eye: THREE.Vector3) => boolean];
  const sides = ([[north, 0.32, (c) => c.z > -4.5], [south, 0, (c) => c.z < 11.5], [east, 0, (c) => c.x < 13], [west, 0, (c) => c.x > -13], [left, 0, (c) => c.x > -9], [right, 0, (c) => c.x < 9], [power, 0, (c) => Math.abs(c.x) < 11 && c.z > 0]] as Side[]).map(([g, low, free], n) => {
    fuse(g); const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 16);
    g.children.filter(isMesh).forEach((m) => { m.material = m.material.clone(); Object.assign(m.material, { clippingPlanes: [plane], clipShadows: true, side: THREE.DoubleSide, shadowSide: THREE.FrontSide }); m.castShadow = n === 0 || n > 3; });
    root.add(g); return { g, low, free, plane, k: null as number | null };
  });
  const chalk = flat(5.6, 1.7, (g, W, H, u) => { g.strokeStyle = g.fillStyle = "rgba(255,255,255,.85)"; g.lineWidth = 6; g.font = `700 ${0.55 * u}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; const c = 0.78 * u; ([[0, 0.5], [1, 0.5], [2, 0], [2, 1], [3, 0.5], [4, 0], [4, 1], [5, 0.5]] as const).forEach(([x, y], i) => { g.strokeRect(6 + x * c, 6 + y * c, c, c); g.fillText(String(i + 1), 6 + (x + 0.5) * c, 8 + (y + 0.5) * c); }); g.beginPath(); g.arc(6 + 6 * c, 6 + c, c * 0.95, -1.3, 1.3); g.stroke(); }, 90, { transparent: true });
  root.add(at(chalk, -3.1, 0.03, 7.35));
  // ---- What moves ----
  const doors = tenants.map((tenant, i) => {
    const shutter = group(box(3.75, 2.35, 0.07, "#b9c4c2", 0.02), ...Array.from({ length: 9 }, (_, k) => at(box(3.75, 0.035, 0.05, "#93a09e", 0), 0, -1.05 + k * 0.26, 0.05)), at(box(0.5, 0.09, 0.08, "#39423f", 0.02), 0, -1.08, 0.08));
    fuse(shutter);
    const shade = new THREE.MeshStandardMaterial({ color: "#d8472f", emissive: "#ff6a2a", emissiveIntensity: 0, roughness: 0.7 }); shade.userData["own"] = true;
    const lamps = both((s) => at(group(at(tube(0.012, 0.012, 0.3, "#39423f", 5), 0, 0.32, 0), size(mesh(new THREE.SphereGeometry(0.21, 16, 12), shade), 1, 1.1, 1), at(tube(0.09, 0.09, 0.05, "#e0a83c", 10), 0, 0.22, 0), at(tube(0.09, 0.09, 0.05, "#e0a83c", 10), 0, -0.22, 0), at(tube(0.02, 0.05, 0.2, "#e0a83c", 6), 0, -0.34, 0)), houseX(i) + s * 2.0, 1.9, WALL + 1.18));
    // A house without a project keeps its door shut and has no lamps.
    if (tenant) root.add(at(shutter, houseX(i), 3.85, WALL - 0.3), ...lamps);
    return { shutter, shade, lamps, shut: 0, want: 0, call: false };
  });
  const rim = hoop();
  root.add(rim.object);
  const chicks = ([[3.6, 8.75], [4.8, 8.95], [6, 8.75], [7.2, 8.95], [8.4, 8.75]] as const).map(([x, z], i) => {
    root.add(at(makeStool(i % 2 ? "#2f6fb0" : "#d8372b"), x, 0, z));
    const c = at(makeChick(nth(["#ffd84f", "#ffc23c", "#fff0c4"], i)), x, 0.5, z); c.rotation.y = Math.PI - (x - 8) * 0.13; root.add(c); return c;
  });
  const riders = ([["#e0a83c", "#7650c9"], ["#2f6f9f", "#c5341f"]] as const).map(([bike, shirt]) => { const r = group(fuse(group(motorbike(bike), at(group(at(size(ball(0.3, shirt, 14), 0.9, 1.25, 0.95), 0, 0.3, 0), at(ball(0.25, "#efbf95", 14), 0.02, 0.82, 0), at(size(ball(0.29, bike, 14), 1, 0.8, 1), 0, 0.92, 0)), -0.25, 1.02, 0)))); r.scale.setScalar(1.25); root.add(r); return r; });
  // Sparrows on the wire. A dunk frightens them away for a moment.
  const birds = Array.from({ length: 6 }, (_, i) => { const x = -5.6 + i * 0.62 + (i > 3 ? 1.1 : 0); const b = fuse(group(size(ball(0.12, "#6b5444", 10), 1, 0.95, 1.35), at(ball(0.085, "#57443a", 8), 0, 0.1, 0.12), at(turn(cone(0.025, 0.07, "#e0a83c", 5), Math.PI / 2), 0, 0.1, 0.22), at(turn(box(0.06, 0.02, 0.18, "#4b3a31", 0), 0.2), 0, 0, -0.2))); const home = [x, 7.45 + (x / 14) ** 2 * 0.9, -2.9] as const; at(b, ...home); b.rotation.y = 0.4 - i * 0.3; root.add(b); return { b, home, away: 0 }; });
  /** `eye` is the camera. Houses between it and the street sink, the others stand. */
  const clearView = (eye: THREE.Vector3, dt: number): void => sides.forEach((s, n) => {
    const to = s.free(eye) ? 1 : 0; s.k = s.k === null || !dt ? to : s.k + (to - s.k) * (1 - Math.exp(-7 * dt)); if (Math.abs(s.k - to) < 0.003) s.k = to;
    s.plane.constant = s.low + (s.k ?? 1) * 14; s.g.visible = s.plane.constant > 0.02;
    if (s.g === power) birds.forEach((x) => (x.b.visible = (s.k ?? 1) > 0.6));
    if (!n) doors.forEach((d) => { d.shutter.visible = s.plane.constant > 5; d.lamps.forEach((l) => (l.visible = s.plane.constant > 2.4)); });
  });
  let time = 0; let party = 0; let bend = 0; let speed = 0; let rattle = 0;
  return {
    root, doors, clearView,
    namesHidden: (): boolean => nth(sides, 0).plane.constant < 4,
    cheer: (): void => { party = 3.4; birds.forEach((x, i) => (x.away = 5 + i * 0.35)); },
    hit: (force: number): void => { speed -= force; rattle = Math.max(rattle, force / 6); },
    update(dt: number, orb: THREE.Vector3 | null): void {
      time += dt; party = Math.max(0, party - dt); rattle = Math.max(0, rattle - dt * 1.6);
      speed += (-bend * 420 - speed * 9) * dt; bend = Math.max(-0.55, Math.min(0.2, bend + speed * dt));
      rim.iron.rotation.z = -bend * 0.62; rim.board.rotation.z = Math.sin(time * 46) * rattle * 0.03;
      rim.net.update(dt, -bend * 0.62, orb);
      for (const d of doors) { d.shut += (d.want - d.shut) * (1 - Math.exp(-3 * dt)); d.shutter.position.y = 3.85 - d.shut * 1.35; d.shade.emissiveIntensity += ((d.call ? 0.65 + Math.sin(time * 5) * 0.3 : 0) - d.shade.emissiveIntensity) * Math.min(1, dt * 6); d.lamps.forEach((l, i) => (l.rotation.z = Math.sin(time * (d.call ? 4 : 1.4) + i) * (d.call ? 0.12 : 0.04))); }
      chicks.forEach((c, i) => (c.position.y = 0.5 + Math.abs(Math.sin(time * (party ? 9 : 2.1) + i)) * (party ? 0.55 : 0.04)));
      riders.forEach((r, i) => { const lap = (time * (i ? 4.2 : 5) + i * 31 + 9) % 74; r.position.set((i ? 1 : -1) * (lap - 27), 0.02 + Math.abs(Math.sin(time * 9 + i)) * 0.02, i ? 0.1 : -1.65); r.rotation.y = i ? 0 : Math.PI; });
      birds.forEach((x, i) => { x.away = Math.max(0, x.away - dt); const k = Math.min(1, x.away / 1.2, (5 + i * 0.35 - x.away) * 1.6); const far = x.away ? Math.max(0, k) : 0; x.b.position.set(x.home[0] + far * (2.5 + i * 0.8) * Math.sin(time * 1.1 + i), x.home[1] + far * (1.2 + (i % 3) * 0.5) + (far ? Math.sin(time * 22 + i) * 0.06 : 0), x.home[2] + far * 1.2); x.b.rotation.z = far ? Math.sin(time * 24 + i) * 0.4 : 0; });
    },
  };
}
