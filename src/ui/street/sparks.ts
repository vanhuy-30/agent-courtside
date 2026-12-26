/** Dust, paper and a ring of light for the big moments. */
import * as THREE from "three";
import { RIM } from "./block.ts";
import { mesh, nth, turn } from "./kit.ts";

const DUST = 40;
const PAPER = 230;
const INKS = ["#f0733c", "#ffd84f", "#2460b4", "#1c7a54", "#fff6e6", "#b23a68", "#7650c9"].map((c) => new THREE.Color(c));
const HIDDEN = -9;

export function makeSparks(scene: THREE.Scene, still: () => boolean) {
  const [m, q, e, s, v] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3()] as const;
  const spread = (wide: number): number => (Math.random() - 0.5) * wide;

  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: "#f4ead6", transparent: true, opacity: 0.8 }), DUST);
  const dust = Array.from({ length: DUST }, () => ({ life: 0, at: new THREE.Vector3(0, HIDDEN, 0), speed: new THREE.Vector3(), r: 0.1, slow: 1 }));
  let next = 0;
  function puff(x: number, y: number, z: number, { n = 5, wide = 1, up = 0.4, r = 0.12, slow = 1 } = {}): void {
    if (still()) return;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * 6.283 + Math.random();
      const d = nth(dust, next++);
      d.at.set(x, y, z);
      d.speed.set(Math.cos(a) * wide, up * (0.5 + Math.random()), Math.sin(a) * wide);
      Object.assign(d, { life: 1, r: r * (0.7 + Math.random() * 0.6), slow });
    }
  }

  const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.24), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), PAPER);
  const bits = Array.from({ length: PAPER }, (_, i) => {
    paper.setColorAt(i, nth(INKS, i));
    return { at: new THREE.Vector3(0, HIDDEN, 0), speed: new THREE.Vector3(), r: Math.random() * 6, spin: 3 + Math.random() * 7 };
  });
  for (const cloud of [puffs, paper]) {
    cloud.frustumCulled = false;
    scene.add(cloud);
  }

  const light = new THREE.MeshBasicMaterial({ color: "#fff3c4", transparent: true, opacity: 0, depthWrite: false });
  const wave = turn(mesh(new THREE.RingGeometry(0.86, 1, 56), light), 0, Math.PI / 2 - 0.5);
  wave.castShadow = wave.receiveShadow = false;
  wave.position.copy(RIM);
  scene.add(wave);
  let waveAt = HIDDEN * -1;

  /** Two paper cannons, one on each side of the hoop. */
  function party(): void {
    if (still()) return;
    waveAt = 0;
    bits.forEach((b, i) => {
      const side = i % 2 ? 1 : -1;
      b.at.set(RIM.x - 0.4 + spread(0.4), 0.4, RIM.z + side * 3.1);
      b.speed.set(-3.4 + spread(5.5), 10.5 + Math.random() * 5, -side * 1.2 + spread(4.4)).multiplyScalar(0.55 + Math.random() * 0.65);
    });
  }
  function move(dt: number): void {
    dust.forEach((d, i) => {
      if (d.life > 0) {
        d.life -= dt * 1.5 * d.slow;
        d.at.addScaledVector(d.speed, dt);
        d.speed.x *= 1 - 2 * dt;
        d.speed.z *= 1 - 2 * dt;
      }
      puffs.setMatrixAt(i, m.compose(d.at, q.identity(), s.setScalar(d.life > 0 ? d.r * (1.7 - d.life) * Math.min(1, d.life * 2.4) : 0)));
    });
    puffs.instanceMatrix.needsUpdate = true;
    bits.forEach((b, i) => {
      if (b.at.y > -1) {
        b.speed.y -= 9 * dt;
        b.speed.multiplyScalar(Math.exp(-1.5 * dt));
        b.speed.y = Math.max(b.speed.y, -1.9);
        b.at.addScaledVector(v.set(b.speed.x + Math.sin(b.r * 1.3) * 0.7, b.speed.y, b.speed.z), dt);
        b.r += dt * b.spin;
        if (b.at.y < 0.12) b.at.y = HIDDEN;
      }
      paper.setMatrixAt(i, m.compose(b.at, q.setFromEuler(e.set(b.r, b.r * 0.6, b.r * 0.3)), s.setScalar(1)));
    });
    paper.instanceMatrix.needsUpdate = true;
    waveAt += dt;
    wave.visible = waveAt < 0.6;
    wave.scale.setScalar(0.5 + waveAt * 6.5);
    light.opacity = Math.max(0, 0.9 - waveAt * 1.6);
  }
  return { puff, party, move };
}
