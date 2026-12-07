import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { placedStructures, type PipeRow, type StructureRow } from '../lib/survey.ts';

/** Pipes with a read invert sit at that level. Others are drawn 1 m under the ground so the run is visible. */
export function SiteView3D({
  structures,
  pipes,
  visible,
  layerKey,
  activeIds,
  onPipe,
}: {
  structures: StructureRow[];
  pipes: PipeRow[];
  visible: (lineId: string) => boolean;
  layerKey: string;
  activeIds: string[];
  onPipe?: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const pick = useRef(onPipe);
  pick.current = onPipe;
  const activeKey = activeIds.join(',');

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    const placed = placedStructures(structures);
    if (placed.length === 0) return;
    const byId = new Map(structures.map((row) => [row.id, row]));
    let sumE = 0;
    let sumN = 0;
    for (const row of placed) {
      sumE += row.e as number;
      sumN += row.n as number;
    }
    const centreE = sumE / placed.length;
    const centreN = sumN / placed.length;
    const levels = structures.flatMap((row) => [row.surface, row.invert].filter((value): value is number => value != null));
    const datum = levels.length ? levels.reduce((sum, value) => sum + value, 0) / levels.length : 0;
    const height = (value: number | null, fallback: number) => (value == null ? fallback : value - datum);

    const scene = new THREE.Scene();
    const bg = getComputedStyle(parent).getPropertyValue('--bg').trim() || '#f4f0e4';
    scene.background = new THREE.Color(bg);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    parent.append(renderer.domElement);

    const light = new THREE.DirectionalLight(0xffffff, 1.1);
    light.position.set(40, 80, 30);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0xffffff, 0.65));

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500),
      new THREE.MeshLambertMaterial({ color: 0xc8bfae }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4;
    scene.add(ground);

    const pipeMat = new THREE.MeshLambertMaterial({ color: 0x1d4ed8 });
    const hotMat = new THREE.MeshLambertMaterial({ color: 0x9a3412 });
    const pitMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const meshes: THREE.Object3D[] = [];
    const pipeIds: string[] = [];

    function X(e: number) {
      return e - centreE;
    }
    function Z(n: number) {
      return n - centreN;
    }

    for (const pipe of pipes) {
      if (!visible(pipe.line)) continue;
      const a = byId.get(pipe.from);
      const b = byId.get(pipe.to);
      if (a?.e == null || a.n == null || b?.e == null || b.n == null) continue;
      const start = new THREE.Vector3(X(a.e), height(a.invert, -1), Z(a.n));
      const end = new THREE.Vector3(X(b.e), height(b.invert, -1), Z(b.n));
      const length = start.distanceTo(end);
      if (length < 0.05) continue;
      const radius = Math.max(2.4, (pipe.diameter ?? 300) / 2000);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8), activeKey.split(',').includes(pipe.id) ? hotMat : pipeMat);
      mesh.position.copy(start).lerp(end, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
      mesh.userData.pipeId = pipe.id;
      scene.add(mesh);
      meshes.push(mesh);
      pipeIds.push(pipe.id);
    }

    for (const row of placed) {
      if (!visible(row.line)) continue;
      const top = height(row.surface, 0);
      const bottom = height(row.invert, -1.2);
      const depth = Math.max(0.4, top - bottom);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, depth, 10), pitMat);
      mesh.position.set(X(row.e as number), bottom + depth / 2, Z(row.n as number));
      scene.add(mesh);
      meshes.push(mesh);
      const label = labelSprite(row.id);
      label.position.set(X(row.e as number), top + 1.4, Z(row.n as number));
      scene.add(label);
      meshes.push(label);
    }

    const mid = new THREE.Vector3(0, 0, 0);
    camera.position.set(0, 90, 160);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(mid);
    controls.enableDamping = false;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.update();

    const ray = new THREE.Raycaster();
    function tap(event: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      const hit = ray.intersectObjects(meshes, false).find((item) => item.object.userData.pipeId);
      if (hit) pick.current?.(String(hit.object.userData.pipeId));
    }
    renderer.domElement.addEventListener('pointerup', tap);

    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const width = parent.clientWidth || 320;
      const heightPx = parent.clientHeight || 420;
      if (renderer.domElement.width !== Math.floor(width * renderer.getPixelRatio())) {
        renderer.setSize(width, heightPx, false);
        camera.aspect = width / heightPx;
        camera.updateProjectionMatrix();
      }
      renderer.render(scene, camera);
    };
    draw();

    return () => {
      cancelAnimationFrame(frame);
      renderer.domElement.removeEventListener('pointerup', tap);
      controls.dispose();
      renderer.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
        }
      });
      renderer.domElement.remove();
      void pipeIds;
    };
    // `visible` is read from the render that changed layerKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structures, pipes, layerKey, activeKey]);

  return (
    <div className="map-frame">
      <div ref={host} className="site-3d" />
      <p className="fine">Drag to orbit. Pinch to zoom. A pipe without an invert is drawn 1 m under the ground.</p>
    </div>
  );
}

function labelSprite(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#1a1612';
    context.font = 'bold 36px sans-serif';
    context.textAlign = 'center';
    context.fillText(text, 128, 44);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(8, 2, 1);
  return sprite;
}
