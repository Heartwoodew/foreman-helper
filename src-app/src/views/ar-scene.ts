import * as THREE from 'three';
import { EYE_HEIGHT_M, MAX_RANGE_M, threeCameraBasis, verticalFov, type ArRun, type CameraPose } from '../lib/arview.ts';

export type ArScene = {
  setView(userE: number, userN: number, pose: CameraPose, fovH: number): void;
  resize(): void;
  render(): void;
  dispose(): void;
};

/** Translucent pipe tubes in the local grid. The renderer stays clear so the camera shows through. */
export function mountArScene(host: HTMLElement, runs: ArRun[]): ArScene {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: false });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'ar-gl';
  if (!renderer.getContext()) throw new Error('no-webgl');
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x8a6a45, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.45);
  sun.position.set(40, 90, 16);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.25, 200);
  camera.matrixAutoUpdate = false;

  const meshes: { mesh: THREE.Mesh; e1: number; n1: number; e2: number; n2: number }[] = [];
  for (const run of runs) {
    const start = new THREE.Vector3(run.e1, -run.d1, -run.n1);
    const end = new THREE.Vector3(run.e2, -run.d2, -run.n2);
    const dir = new THREE.Vector3().subVectors(end, start);
    const length = dir.length();
    if (length < 0.05) continue;
    const geometry = new THREE.CylinderGeometry(run.radius, run.radius, length, 16, 1, false);
    const material = new THREE.MeshStandardMaterial({
      color: run.hex,
      transparent: true,
      opacity: 0.78,
      roughness: 0.3,
      metalness: 0.08,
      emissive: run.hex,
      emissiveIntensity: 0.2,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.multiplyScalar(1 / length));
    scene.add(mesh);
    meshes.push({ mesh, e1: run.e1, n1: run.n1, e2: run.e2, n2: run.n2 });
  }

  function resize() {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width < 2 || height < 2) return;
    renderer.setSize(width, height, false);
  }

  function setView(userE: number, userN: number, pose: CameraPose, fovH: number) {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width < 2 || height < 2) return;
    camera.fov = verticalFov(fovH, width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const basis = threeCameraBasis(pose);
    camera.matrix.makeBasis(
      new THREE.Vector3(basis.right.x, basis.right.y, basis.right.z),
      new THREE.Vector3(basis.up.x, basis.up.y, basis.up.z),
      new THREE.Vector3(basis.back.x, basis.back.y, basis.back.z),
    );
    camera.matrix.setPosition(userE, EYE_HEIGHT_M, -userN);
    camera.matrixWorldNeedsUpdate = true;
    for (const item of meshes) {
      const near = Math.min(Math.hypot(item.e1 - userE, item.n1 - userN), Math.hypot(item.e2 - userE, item.n2 - userN));
      item.mesh.visible = near <= MAX_RANGE_M;
    }
  }

  return {
    setView,
    resize,
    render() {
      renderer.render(scene, camera);
    },
    dispose() {
      for (const item of meshes) {
        item.mesh.geometry.dispose();
        const material = item.mesh.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
