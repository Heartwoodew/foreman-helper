import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { planToScene } from '../lib/scene.ts';
import { pitKind, placedStructures, type PipeRow, type StructureRow } from '../lib/survey.ts';

/** Pipes with a read invert sit at that level. Others are drawn 1 m under the ground so the run is visible. */
export function SiteView3D({
  structures,
  pipes,
  visible,
  layerKey,
  activeIds,
  focusLine,
  onPipe,
}: {
  structures: StructureRow[];
  pipes: PipeRow[];
  visible: (lineId: string) => boolean;
  layerKey: string;
  activeIds: string[];
  /** When set, the camera frames this line and the other runs are dimmed. */
  focusLine?: string;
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
    const dimMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.18 });
    const pitMat = new THREE.MeshLambertMaterial({ color: 0xf4f1ea });
    const grateMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const headMat = new THREE.MeshLambertMaterial({ color: 0x78716c });
    const meshes: THREE.Object3D[] = [];
    const pipeIds: string[] = [];

    function place(e: number, n: number) {
      return planToScene(e, n, centreE, centreN);
    }

    for (const pipe of pipes) {
      if (!visible(pipe.line)) continue;
      const a = byId.get(pipe.from);
      const b = byId.get(pipe.to);
      if (a?.e == null || a.n == null || b?.e == null || b.n == null) continue;
      const startPoint = place(a.e, a.n);
      const endPoint = place(b.e, b.n);
      const start = new THREE.Vector3(startPoint.x, height(a.invert, -1), startPoint.z);
      const end = new THREE.Vector3(endPoint.x, height(b.invert, -1), endPoint.z);
      const length = start.distanceTo(end);
      if (length < 0.05) continue;
      const radius = Math.max(0.55, (pipe.diameter ?? 300) / 2000);
      const onRun = !focusLine || pipe.line === focusLine;
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8), !onRun ? dimMat : activeKey.split(',').includes(pipe.id) ? hotMat : pipeMat);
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
      const kind = pitKind(row);
      const onRun = !focusLine || row.line === focusLine;
      const mesh = chamberMesh(kind, depth, onRun ? pitMat : dimMat, onRun ? headMat : dimMat);
      const spot = place(row.e as number, row.n as number);
      mesh.position.set(spot.x, bottom + depth / 2, spot.z);
      const capWidth = kind === 'double' ? 6.4 : kind === 'grate' ? 5.2 : kind === 'headwall' ? 6.2 : kind === 'manhole' ? 4.6 : 3.8;
      const capDepth = kind === 'grate' ? 1.8 : kind === 'double' ? 3.4 : kind === 'manhole' ? 4.6 : 3.8;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(capWidth, 0.18, capDepth), grateMat);
      cap.position.y = depth / 2 + 0.05;
      mesh.add(cap);
      scene.add(mesh);
      meshes.push(mesh);
      const label = labelSprite(row.id);
      label.position.set(spot.x, top + 1.4, spot.z);
      scene.add(label);
      meshes.push(label);
    }

    const framed = focusLine ? placed.filter((row) => row.line === focusLine) : placed;
    const frameRows = framed.length ? framed : placed;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const row of frameRows) {
      const spot = place(row.e as number, row.n as number);
      const x = spot.x;
      const z = spot.z;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const mid = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const span = Math.max(16, maxX - minX, maxZ - minZ);
    // Camera sits on the south side (+z) and looks north, so east stays on the right.
    camera.position.set(mid.x + span * 0.15, span * 0.75, mid.z + span * 0.95);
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
  }, [structures, pipes, layerKey, activeKey, focusLine]);

  return (
    <div className="map-frame">
      <div ref={host} className="site-3d" />
      <p className="fine">Drag to orbit. Pinch to zoom. A pipe without an invert is drawn 1 m under the ground.</p>
    </div>
  );
}

function chamberMesh(kind: ReturnType<typeof pitKind>, depth: number, pitMat: THREE.Material, headMat: THREE.Material) {
  if (kind === 'manhole') return new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, depth, 20), pitMat);
  if (kind === 'headwall') return new THREE.Mesh(new THREE.BoxGeometry(6, depth * 0.7, 2.4), headMat);
  if (kind === 'grate') return new THREE.Mesh(new THREE.BoxGeometry(5, depth, 1.6), pitMat);
  if (kind === 'double') return new THREE.Mesh(new THREE.BoxGeometry(6.2, depth, 3.2), pitMat);
  return new THREE.Mesh(new THREE.BoxGeometry(3.6, depth, 3.6), pitMat);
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
