/** Everyone in the street. Each one is recognisable by its head, its colour and its number. */
import * as THREE from "three";
import { at, ball, both, box, cone, drawn, FONT, fuse, group, mesh, paint, pill, ring, size, tube, turn, wire, type Point } from "./kit.ts";

const INK = "#1a1512";
const dark = (c: string, k: number): string => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`;

function eye(r = 0.085): THREE.Group {
  return group(ball(r, paint(INK, { roughness: 0.25 }), 14), at(ball(r * 0.34, paint("#ffffff", { emissive: "#ffffff", emissiveIntensity: 0.6 }), 8), r * 0.35, r * 0.4, r * 0.82));
}

interface Head {
  eyes: THREE.Object3D[];
  parts: THREE.Object3D[];
}
/** Heads are centred on (0, 0, 0) and about 0.6 wide. `eyes` blink. */
const HEADS = {
  owl(): Head {
    const eyes = both((s) => at(group(size(ball(0.255, "#fff6e4"), 1, 1, 0.35), at(ring(0.255, 0.028, paint("#e0a83c", { roughness: 0.4 })), 0, 0, 0.04), at(eye(0.13), 0, 0, 0.09)), s * 0.255, 0.06, 0.5));
    return { eyes, parts: [
      size(ball(0.6, "#8a6a4c", 28), 1.04, 0.96, 0.95), ...eyes,
      at(turn(cone(0.09, 0.2, "#f0a63a", 10), Math.PI * 0.62), 0, -0.1, 0.62),
      ...both((s) => at(turn(cone(0.15, 0.4, "#6d5138", 8), 0, 0, -s * 0.5), s * 0.42, 0.55, 0.05)),
      at(size(ball(0.3, "#c9a67e"), 1, 0.5, 0.5), 0, -0.36, 0.35),
    ] };
  },
  buffalo(): Head {
    const skin = "#5d6472";
    const eyes = both((s) => at(eye(0.09), s * 0.25, 0.1, 0.51));
    const horn = (s: number): THREE.Group => group(wire([[s * 0.38, 0.3, 0], [s * 0.72, 0.36, -0.02], [s * 0.98, 0.56, 0], [s * 0.94, 0.86, 0.04]], 0.1, "#e9dcc0", 24), at(ball(0.098, "#e9dcc0", 12), s * 0.38, 0.3, 0), at(turn(cone(0.1, 0.24, "#cdbb98", 10), 0, 0, s * 0.32), s * 0.9, 0.96, 0.05));
    return { eyes, parts: [
      size(ball(0.58, skin, 28), 0.98, 0.98, 0.94), ...eyes, ...both(horn),
      at(size(ball(0.4, "#99a0ab", 24), 1, 0.66, 0.72), 0, -0.22, 0.42),
      ...both((s) => at(size(ball(0.055, "#3c414b", 10), 1, 1.2, 0.6), s * 0.14, -0.14, 0.69)),
      at(turn(ring(0.12, 0.017, "#3c414b", Math.PI), 0, 0, Math.PI), 0, -0.28, 0.685),
      ...both((s) => at(turn(size(ball(0.2, "#4d5361", 14), 1.25, 0.6, 0.4), 0, 0, -s * 0.35), s * 0.64, 0.02, -0.02)),
      ...[-0.1, 0.05, 0.16].map((x, i) => at(turn(cone(0.09, 0.3, "#31353e", 7), -0.35, 0, -x * 3), x, 0.6 - i * 0.02, 0.1)),
    ] };
  },
  cat(): Head {
    const fur = "#ec9b45";
    const eyes = both((s) => at(eye(0.105), s * 0.24, 0.06, 0.5));
    const stripe = paint("#bf6a22");
    return { eyes, parts: [
      size(ball(0.58, fur, 28), 1.06, 0.93, 0.95), ...eyes,
      ...both((s) => at(turn(group(size(cone(0.23, 0.42, fur, 4), 1, 1, 0.55), at(size(cone(0.13, 0.27, "#ffc9b4", 4), 1, 1, 0.4), 0, -0.03, 0.09)), 0, 0, -s * 0.32), s * 0.38, 0.56, 0)),
      ...both((s) => at(size(ball(0.15, "#fff3e2", 14), 1, 0.8, 0.7), s * 0.1, -0.17, 0.5)),
      at(size(ball(0.055, "#e2676b", 10), 1.2, 0.8, 0.8), 0, -0.08, 0.61),
      ...both((s) => [0.09, -0.03].map((y) => at(turn(tube(0.009, 0.009, 0.42, "#fff8ec", 5), 0, s * 0.3, Math.PI / 2 + s * y * 2.2), s * 0.42, -0.17 + y, 0.45))).flat(),
      ...[-0.15, 0, 0.15].map((x) => at(turn(size(mesh(new THREE.SphereGeometry(0.1, 10, 8), stripe), 0.36, 1.5, 0.5), -0.55), x, 0.43, 0.32)),
      ...both((s) => [0.02, -0.14].map((y) => at(turn(size(mesh(new THREE.SphereGeometry(0.1, 10, 8), stripe), 0.35, 0.35, 1.3), 0, s * 0.5), s * 0.55, y, 0.2))).flat(),
    ] };
  },
  rooster(): Head {
    const eyes = both((s) => at(eye(0.085), s * 0.27, 0.1, 0.46));
    const comb = paint("#dc3326");
    return { eyes, parts: [
      size(ball(0.55, "#fbf3e2", 28), 0.98, 1.02, 0.94), ...eyes,
      ...([[0.26, 0.5, 0.15], [0.05, 0.6, 0.19], [-0.19, 0.56, 0.16]] as const).map(([z, y, r]) => at(size(mesh(new THREE.SphereGeometry(r, 14, 10), comb), 0.5, 1.15, 0.9), 0, y, z)),
      at(turn(cone(0.13, 0.32, "#f3ab2f", 10), Math.PI / 2), 0, -0.05, 0.62),
      ...both((s) => at(size(mesh(new THREE.SphereGeometry(0.09, 12, 10), comb), 0.7, 1.3, 0.6), s * 0.07, -0.27, 0.53)),
      ...both((s) => at(size(ball(0.09, "#f6b9a4", 10), 1, 0.7, 0.3), s * 0.38, -0.1, 0.37)),
    ] };
  },
  bear(): Head {
    const fur = "#a87449";
    const eyes = both((s) => at(eye(0.09), s * 0.23, 0.08, 0.5));
    return { eyes, parts: [
      size(ball(0.58, fur, 28), 1.03, 0.96, 0.95), ...eyes,
      ...both((s) => at(group(size(ball(0.19, fur, 16), 1, 1, 0.6), at(size(ball(0.115, "#e3b98c", 12), 1, 1, 0.5), 0, 0, 0.09)), s * 0.42, 0.47, 0)),
      at(size(ball(0.26, "#f0d3ae", 18), 1.05, 0.78, 0.75), 0, -0.16, 0.42), at(size(ball(0.085, INK, 12), 1.25, 0.85, 0.8), 0, -0.05, 0.62),
      at(turn(ring(0.075, 0.014, "#6b4528", Math.PI), 0, 0, Math.PI), 0, -0.2, 0.61),
    ] };
  },
  pig(): Head {
    const skin = "#f0a9a4";
    const eyes = both((s) => at(eye(0.085), s * 0.25, 0.1, 0.49));
    return { eyes, parts: [
      size(ball(0.58, skin, 28), 1.04, 0.95, 0.95), ...eyes,
      ...both((s) => at(turn(size(cone(0.2, 0.34, "#e58f8d", 4), 1, 1, 0.5), 0.45, 0, -s * 0.45), s * 0.4, 0.52, 0.1)),
      at(turn(tube(0.18, 0.2, 0.16, "#e58f8d", 20), Math.PI / 2), 0, -0.1, 0.58), ...both((s) => at(size(ball(0.04, "#a44f55", 10), 0.8, 1.2, 0.5), s * 0.07, -0.1, 0.665)),
      ...both((s) => at(size(ball(0.09, "#e88f92", 10), 1, 0.7, 0.3), s * 0.42, -0.1, 0.37)),
    ] };
  },
  penguin(): Head {
    const eyes = both((s) => at(eye(0.085), s * 0.2, 0.08, 0.53));
    return { eyes, parts: [
      size(ball(0.58, "#2c3a50", 28), 1.03, 0.98, 0.95), ...eyes, ...both((s) => at(size(ball(0.3, "#fffaf0", 18), 0.9, 1.05, 0.55), s * 0.18, -0.02, 0.38)),
      at(turn(size(cone(0.13, 0.26, "#f0a63a", 10), 1, 1, 0.7), Math.PI / 2), 0, -0.1, 0.62), ...both((s) => at(size(ball(0.08, "#f6b9a4", 10), 1, 0.7, 0.3), s * 0.36, -0.14, 0.45)),
      at(turn(cone(0.07, 0.24, "#22304a", 7), -0.5), 0, 0.6, -0.02),
    ] };
  },
  rabbit(): Head {
    const fur = "#e9e1d6";
    const eyes = both((s) => at(eye(0.09), s * 0.24, 0.06, 0.5));
    return { eyes, parts: [
      size(ball(0.57, fur, 28), 1.03, 0.95, 0.95), ...eyes,
      ...both((s) => at(turn(group(size(ball(0.17, fur, 16), 0.85, 2.5, 0.55), at(size(ball(0.1, "#f3b9b4", 12), 0.85, 2.9, 0.3), 0, -0.02, 0.085)), 0, 0, -s * 0.16), s * 0.24, 0.78, 0)),
      at(size(ball(0.2, "#fffaf0", 16), 1.1, 0.7, 0.7), 0, -0.17, 0.42), at(size(ball(0.055, "#e2676b", 10), 1.2, 0.8, 0.8), 0, -0.08, 0.57),
      ...both((s) => at(size(ball(0.09, "#f3b9b4", 10), 1, 0.7, 0.3), s * 0.38, -0.12, 0.38)),
    ] };
  },
  lady(): Head {
    const eyes = both((s) => at(eye(0.07), s * 0.2, 0.0, 0.5));
    return { eyes, parts: [
      size(ball(0.54, "#f0c49c", 26), 0.98, 1, 0.94), ...eyes, at(ball(0.06, "#e3a87b", 10), 0, -0.1, 0.53), at(turn(ring(0.13, 0.02, "#b14a3f", Math.PI), 0, 0, Math.PI), 0, -0.17, 0.49),
      ...both((s) => at(size(ball(0.09, "#ee9d84", 10), 1, 0.7, 0.3), s * 0.34, -0.13, 0.4)),
      size(at(ball(0.555, "#33261f", 22), 0, 0.07, -0.09), 1.02, 1, 0.95), at(ball(0.2, "#33261f", 14), 0, -0.22, -0.55),
      at(turn(cone(0.98, 0.62, "#ecd8a2", 36), -0.42), 0, 0.6, -0.16), at(turn(ring(0.96, 0.022, "#c9ad6c"), Math.PI / 2 - 0.42), 0, 0.33, -0.04), at(turn(ring(0.6, 0.012, "#d3b878"), Math.PI / 2 - 0.42), 0, 0.54, -0.13),
    ] };
  },
  rider(): Head {
    const eyes = both((s) => at(eye(0.07), s * 0.2, -0.04, 0.5));
    return { eyes, parts: [
      size(ball(0.54, "#e9b88c", 26), 0.98, 1, 0.94), ...eyes, at(ball(0.06, "#dba077", 10), 0, -0.13, 0.53), at(turn(ring(0.14, 0.02, "#a2553c", Math.PI), 0, 0, Math.PI), 0, -0.2, 0.48),
      at(size(ball(0.6, "#e8a72c", 26), 1, 0.92, 1), 0, 0.16, -0.05), at(size(tube(0.4, 0.4, 0.05, "#c98818", 22), 1, 1, 0.8), 0, 0.2, 0.46), at(box(0.1, 0.06, 1.0, "#fff6e6", 0.02), 0, 0.71, -0.05),
    ] };
  },
  dog(): Head {
    const eyes = both((s) => at(eye(0.085), s * 0.22, 0.08, 0.5));
    return { eyes, parts: [
      size(ball(0.55, "#d9b48a", 26), 1, 0.97, 0.94), ...eyes, at(size(ball(0.26, "#f7e8d2", 18), 1, 0.75, 0.8), 0, -0.17, 0.44), at(ball(0.075, INK, 10), 0, -0.06, 0.65),
      ...both((s) => at(turn(size(ball(0.26, "#8a5a35", 14), 0.45, 1.25, 0.65), 0, 0, s * 0.2), s * 0.55, 0.02, 0)),
      at(tube(0.5, 0.56, 0.2, "#20252b", 24), 0, 0.42, -0.02), at(ball(0.49, "#20252b", 20), 0, 0.47, -0.03), at(size(tube(0.34, 0.34, 0.05, "#20252b", 20), 1, 1, 0.9), 0, 0.36, 0.44),
    ] };
  },
  person(): Head {
    const eyes = both((s) => at(eye(0.07), s * 0.2, 0.02, 0.5));
    return { eyes, parts: [
      size(ball(0.54, "#efbf95", 26), 0.98, 1, 0.94), ...eyes, at(ball(0.065, "#e3a87b", 10), 0, -0.09, 0.53), at(turn(ring(0.13, 0.02, "#a2553c", Math.PI), 0, 0, Math.PI), 0, -0.17, 0.49),
      ...both((s) => at(size(ball(0.12, "#efbf95", 10), 0.6, 1, 0.8), s * 0.53, -0.02, 0)),
      size(at(ball(0.55, "#2c211c", 22), 0, 0.09, -0.1), 1.02, 0.95, 0.95),
      at(ball(0.545, "#f0733c", 24), 0, 0.17, -0.02), at(size(tube(0.38, 0.38, 0.05, "#d95f29", 22), 1, 1, 0.95), 0, 0.22, 0.45), at(ball(0.06, "#d95f29", 8), 0, 0.72, -0.02),
    ] };
  },
};

export type HeadName = keyof typeof HEADS;

const TAILS: Partial<Record<HeadName, () => THREE.Object3D>> = {
  penguin: () => at(turn(size(ball(0.2, "#22304a", 12), 0.8, 0.35, 1), 0.6), 0, 0.72, -0.48),
  rabbit: () => at(ball(0.16, "#fffaf0", 12), 0, 0.78, -0.48),
  bear: () => at(ball(0.13, "#a87449", 12), 0, 0.82, -0.46),
  pig: () => at(ring(0.1, 0.03, "#e58f8d", 5), 0, 0.85, -0.5),
  owl: () => at(turn(size(ball(0.3, "#6d5138", 12), 0.9, 0.35, 1.1), 0.7), 0, 0.85, -0.48),
  buffalo: () => group(wire([[0, 0.9, -0.38], [0, 0.75, -0.7], [0.1, 0.45, -0.78]], 0.035, "#5d6472"), at(ball(0.09, "#31353e", 8), 0.1, 0.42, -0.78)),
  cat: () => wire([[0, 0.85, -0.38], [0.1, 0.72, -0.85], [0.35, 1.15, -1], [0.22, 1.5, -0.95]], 0.075, "#ec9b45"),
  rooster: () => group(...["#1c7a54", "#e0a83c", "#c5341f", "#17443a"].map((c, i) => wire([[(i - 1.5) * 0.08, 0.95, -0.34], [(i - 1.5) * 0.18, 1.45 + i * 0.06, -0.75], [(i - 1.5) * 0.26, 1.15 + i * 0.07, -1.12]] satisfies Point[], 0.075, c))),
};

/** The parts that a pose moves. */
export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  eyes: THREE.Object3D[];
  legs: [THREE.Group, THREE.Group];
  arms: [THREE.Group, THREE.Group];
}
interface Outfit {
  head: HeadName;
  color: string;
  limb: string;
  number?: number | null;
  shirt?: THREE.Material;
}

/** Everyone faces +z. */
export function makePerson({ head, color, number = null, limb, shirt }: Outfit): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const trim = paint("#fff6e6");
  const cloth = shirt ?? paint(color);
  const leg = (s: number): THREE.Group => {
    const pivot = at(new THREE.Group(), s * 0.21, 0.68, 0);
    pivot.add(at(tube(0.2, 0.235, 0.34, dark(color, 0.78)), 0, -0.08, 0), at(tube(0.095, 0.085, 0.36, limb), 0, -0.36, 0), at(tube(0.115, 0.115, 0.1, trim), 0, -0.48, 0), at(box(0.27, 0.17, 0.44, "#f7f3ea", 0.08), 0, -0.585, 0.07), at(box(0.275, 0.06, 0.45, color, 0.03), 0, -0.645, 0.07));
    return pivot;
  };
  const arm = (s: number): THREE.Group => {
    const pivot = at(new THREE.Group(), s * 0.46, 1.36, 0);
    pivot.add(at(ball(0.15, cloth, 14), 0, -0.02, 0), at(pill(0.092, 0.4, limb), 0, -0.29, 0), at(ball(0.135, limb, 14), 0, -0.58, 0));
    pivot.rotation.z = s * 0.24;
    return pivot;
  };
  const torso = mesh(new THREE.LatheGeometry([[0, 0.56], [0.4, 0.56], [0.455, 0.72], [0.46, 1.0], [0.42, 1.3], [0.3, 1.5], [0.16, 1.56], [0, 1.56]].map(([x, y]) => new THREE.Vector2(x, y)), 28), cloth);
  body.add(torso, at(turn(ring(0.2, 0.04, trim), Math.PI / 2), 0, 1.53, 0), at(turn(ring(0.425, 0.028, trim), Math.PI / 2), 0, 0.6, 0));
  if (number !== null) {
    const material = drawn(256, 192, (g, w, h) => {
      g.font = `700 ${number > 999 ? 120 : 170}px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#fff6e6";
      g.fillText(String(number), w / 2, h * 0.54);
    }, { transparent: true, emissive: "#fff6e6", emissiveIntensity: 0.25 });
    for (const start of [-0.68, Math.PI - 0.68]) {
      const patch = mesh(new THREE.CylinderGeometry(0.452, 0.472, 0.5, 18, 1, true, start, 1.36), material);
      patch.castShadow = false;
      body.add(at(patch, 0, 1.02, 0));
    }
  }
  const { parts, eyes } = HEADS[head]();
  const skull = at(new THREE.Group(), 0, 1.98, 0).add(...parts);
  const legs = both(leg);
  const arms = both(arm);
  body.add(skull, ...arms);
  const tail = TAILS[head]?.();
  if (tail) body.add(tail);
  root.add(body, ...legs);
  [...legs, ...arms].forEach((l) => fuse(l));
  fuse(skull, eyes);
  eyes.forEach((e) => fuse(e));
  fuse(body, [skull, ...arms]);
  return { root, body, head: skull, eyes, legs, arms };
}

export function makeReferee(): Rig {
  const stripes = drawn(256, 64, (g, w, h) => {
    for (let i = 0; i < 16; i += 1) {
      g.fillStyle = i % 2 ? "#20252b" : "#f7f3ea";
      g.fillRect((i * w) / 16, 0, w / 16, h);
    }
  });
  const p = makePerson({ head: "dog", color: "#30363d", limb: "#d9b48a", shirt: stripes });
  p.body.add(at(ball(0.075, paint("#e0a83c", { roughness: 0.3 }), 10), 0, 1.42, 0.42));
  return p;
}

export function makeCoach(): Rig {
  const p = makePerson({ head: "person", color: "#13201d", limb: "#efbf95" });
  const board = group(box(0.52, 0.68, 0.05, "#a8703d", 0.02), at(box(0.44, 0.56, 0.02, "#fffaf0", 0.01), 0, -0.03, 0.035), at(box(0.2, 0.07, 0.05, "#8f9aa0", 0.02), 0, 0.31, 0.04));
  p.arms[0].add(at(turn(board, -0.5, 0.2, 0), 0.12, -0.66, 0.2));
  return p;
}

export function makeChick(color: string): THREE.Group {
  const beak = turn(cone(0.06, 0.13, "#f0862f", 8), Math.PI / 2);
  return group(at(size(ball(0.27, color, 16), 1, 0.92, 1.05), 0, 0.25, 0), at(ball(0.2, color, 16), 0, 0.58, 0.05), at(beak, 0, 0.56, 0.28), ...both((s) => at(ball(0.032, INK, 8), s * 0.09, 0.62, 0.23)), ...both((s) => at(turn(size(ball(0.15, dark(color, 0.9), 10), 0.35, 0.7, 1), 0.3), s * 0.26, 0.28, -0.02)), at(turn(cone(0.06, 0.16, color, 6), -0.4), 0, 0.8, 0));
}

export function makeBall(): THREE.Mesh {
  const material = drawn(512, 256, (g, w, h) => {
    g.fillStyle = "#e8702f";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#3a1c0d";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(0, h / 2);
    g.lineTo(w, h / 2);
    for (const x of [0, 0.25, 0.5, 0.75, 1]) { g.moveTo(x * w, 0); g.lineTo(x * w, h); }
    for (const x of [0.125, 0.625]) { g.moveTo(x * w - 40, 0); g.bezierCurveTo(x * w + 45, h * 0.3, x * w + 45, h * 0.7, x * w - 40, h); }
    g.stroke();
  }, { roughness: 0.6 });
  return mesh(new THREE.SphereGeometry(0.29, 28, 20), material);
}

/** One animal for each project, by its place in the config. The last one is for folders outside of it. */
const ANIMALS: readonly { head: HeadName; limb: string }[] = [
  { head: "cat", limb: "#ec9b45" }, { head: "owl", limb: "#8a6a4c" }, { head: "bear", limb: "#a87449" }, { head: "buffalo", limb: "#5d6472" },
  { head: "pig", limb: "#f0a9a4" }, { head: "rooster", limb: "#f3b04a" }, { head: "penguin", limb: "#2c3a50" }, { head: "rabbit", limb: "#e9e1d6" },
];
export const makeWorker = (look: number, color: string, number: number | null = null): Rig => makePerson({ ...(look < 0 ? { head: "person", limb: "#efbf95" } as const : (ANIMALS[look % ANIMALS.length] as (typeof ANIMALS)[number])), color, number });
