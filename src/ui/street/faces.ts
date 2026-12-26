/** The faces in the lists are the people of the street, photographed once. */
import * as THREE from "three";
import { at, dispose } from "./kit.ts";
import { makeWorker } from "./people.ts";

export function photograph(looks: readonly { look: number; colour: string }[]): Map<number, string> {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(112, 112);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 20);
  camera.position.set(-0.7, 2.35, 5.9);
  camera.lookAt(0, 2.02, 0);
  scene.add(new THREE.HemisphereLight("#ffffff", "#cdb188", 2), at(new THREE.DirectionalLight("#fff0d2", 2.3), -3, 4, 5));
  const faces = new Map<number, string>();
  for (const { look, colour } of looks) {
    const { root, arms } = makeWorker(look, colour);
    for (const arm of arms) arm.visible = false;
    scene.add(root);
    renderer.render(scene, camera);
    faces.set(look, renderer.domElement.toDataURL());
    scene.remove(root);
    dispose(root);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return faces;
}
