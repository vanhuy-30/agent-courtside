/** Small building blocks. Every shape in the street is made from these; there are no model files. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Point = readonly [x: number, y: number, z: number];
type Paint = string | THREE.Material;
type Look = THREE.MeshStandardMaterialParameters;

export const nth = <T,>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length] as T;
/** One for the left side and one for the right. */
export const both = <T,>(make: (side: number) => T): [T, T] => [make(-1), make(1)];

const paints = new Map<string, THREE.MeshStandardMaterial>();
export function paint(color: string, more: Look = {}): THREE.MeshStandardMaterial {
  const key = color + JSON.stringify(more);
  const known = paints.get(key) ?? new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...more });
  paints.set(key, known);
  return known;
}
export const at = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => (o.position.set(x, y, z), o);
export const turn = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => (o.rotation.set(x, y, z), o);
export const size = <T extends THREE.Object3D>(o: T, x: number, y = x, z = x): T => (o.scale.set(x, y, z), o);
export function mesh(geometry: THREE.BufferGeometry, material: Paint): THREE.Mesh {
  const m = new THREE.Mesh(geometry, typeof material === "string" ? paint(material) : material);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** Nobody sees the round edge of a thin plank, but the graphics card has to draw it. */
const ROUND_FROM = 0.03;
export const box = (w: number, h: number, d: number, c: Paint, r = 0.05): THREE.Mesh => mesh(r >= ROUND_FROM ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d), c);
export const ball = (r: number, c: Paint, detail = 20): THREE.Mesh => mesh(new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7)), c);
export const tube = (r1: number, r2: number, h: number, c: Paint, sides = 16): THREE.Mesh => mesh(new THREE.CylinderGeometry(r1, r2, h, sides), c);
export const cone = (r: number, h: number, c: Paint, sides = 16): THREE.Mesh => mesh(new THREE.ConeGeometry(r, h, sides), c);
export const ring = (r: number, thick: number, c: Paint, arc = Math.PI * 2): THREE.Mesh => mesh(new THREE.TorusGeometry(r, thick, 8, 28, arc), c);
export const pill = (r: number, h: number, c: Paint): THREE.Mesh => mesh(new THREE.CapsuleGeometry(r, h, 6, 14), c);
export const wire = (points: readonly Point[], r: number, c: Paint, steps = 20): THREE.Mesh => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, 6), c);
export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  if (children.length) g.add(...children);
  return g;
}

export type Brush = CanvasRenderingContext2D;
/** A surface with a picture on it. */
export function drawn(w: number, h: number, draw: (g: Brush, w: number, h: number) => void, more: Look = {}): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (g) draw(g, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, ...more });
}
export const FONT = '"Barlow Condensed", sans-serif';
export function sign(w: number, h: number, text: string, back: string, ink: string, scale = 0.62): THREE.Mesh {
  const material = drawn(512, Math.round((512 * h) / w), (g, W, H) => {
    g.fillStyle = back;
    g.fillRect(0, 0, W, H);
    g.fillStyle = ink;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let px = H * scale;
    g.font = `700 ${px}px ${FONT}`;
    px *= Math.min(1, (W * 0.9) / g.measureText(text).width);
    g.font = `700 ${px}px ${FONT}`;
    g.fillText(text, W / 2, H * 0.54);
  });
  return mesh(new THREE.PlaneGeometry(w, h), material);
}

export const isMesh = (o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> => o instanceof THREE.Mesh;
const isPlain = (m: THREE.Material): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial && !m.map && !m.transparent && !m.userData["own"] && m.side === THREE.FrontSide;
const solid = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Joins the parts below `node` into one mesh per material. `keep` stays as it is, because it moves by itself. */
export function fuse<T extends THREE.Object3D>(node: T, keep: readonly THREE.Object3D[] = []): T {
  node.updateWorldMatrix(true, true);
  const inverse = node.matrixWorld.clone().invert();
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const collect = (o: THREE.Object3D): void => {
    if (keep.includes(o)) return;
    if (isMesh(o)) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
      g.applyMatrix4(inverse.clone().multiply(o.matrixWorld));
      const m = o.material;
      if (isPlain(m)) {
        const colors = new Float32Array(g.getAttribute("position").count * 3);
        for (let i = 0; i < colors.length; i += 3) m.color.toArray(colors, i);
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      }
      const key = isPlain(m) ? solid : m;
      parts.set(key, [...(parts.get(key) ?? []), g]);
      o.geometry.dispose();
    }
    o.children.forEach(collect);
  };
  collect(node);
  node.clear();
  for (const [material, list] of parts) node.add(mesh(mergeGeometries(list), material));
  keep.forEach((k) => node.add(k));
  return node;
}

/** Gives the memory of everything below `node` back to the graphics card. */
export function dispose(node: THREE.Object3D): void {
  node.traverse((o) => {
    if (!isMesh(o)) return;
    o.geometry.dispose();
    const m = o.material;
    if (m instanceof THREE.MeshStandardMaterial && m.map) {
      m.map.dispose();
      m.dispose();
    }
  });
}
