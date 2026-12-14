import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildingPads, controlStrings, designSamples, pavingRuns, retainingWalls, stormwaterGaps } from '../lib/arcos.ts';
import { MAP_ATTRIBUTION, MapHud } from './MapChrome.tsx';
import { headingCameraOffset } from '../lib/mappose.ts';
import { useRover } from '../rover-context.tsx';
import { useHeading } from '../heading-context.tsx';
import { PoseChrome } from './PoseChrome.tsx';
import { groundYawRadians, pipeModelScale, pipeRadiusMetres, planToScene, SHEET_ORIGIN_E, SHEET_ORIGIN_N } from '../lib/scene.ts';
import { pitKind, placedStructures, type PipeRow, type StructureRow } from '../lib/survey.ts';

/**
 * Optional Blender models. Drop a file in public/models and the next load uses it.
 * A missing file keeps the procedural pit or pipe.
 * Expected names: pit-manhole.glb, pit-inlet.glb, pit-grate.glb, pit-headwall.glb, pipe-pp.glb, pipe-rcp.glb.
 * A pipe model is 1 m long along +Y and about 1 m across. Scale X/Z by the diameter in metres.
 * site-ground.glb is the roads, kerbs and ground, in true north about the sheet origin.
 */
const MODEL_NAMES = {
  manhole: 'pit-manhole.glb',
  inlet: 'pit-inlet.glb',
  grate: 'pit-grate.glb',
  headwall: 'pit-headwall.glb',
  pp: 'pipe-pp.glb',
  rcp: 'pipe-rcp.glb',
  ground: 'site-ground.glb',
} as const;

type SceneQuality = 'high' | 'phone';
type SceneRig = {
  zoom: (direction: 1 | -1) => void;
  reset: () => void;
  focus: (e: number, n: number, heading?: number | null, accuracy?: number | null) => void;
};
const QUALITY_KEY = 'ffh-scene-quality';

function readQuality(): SceneQuality {
  try {
    const saved = localStorage.getItem(QUALITY_KEY);
    if (saved === 'high' || saved === 'phone') return saved;
  } catch {
    /* Private mode keeps the default for this visit. */
  }
  return window.matchMedia('(max-width: 800px)').matches ? 'phone' : 'high';
}

type ModelSet = Partial<Record<keyof typeof MODEL_NAMES, THREE.Group>>;

/** Pipes with a read invert sit at that level. Others are drawn 1 m under the ground so the run is visible. */
export function SiteView3D({
  structures,
  pipes,
  visible,
  layerKey,
  activeIds,
  focusLine,
  onPipe,
  arcos = {},
  onShowPlan,
  optionsOpen = false,
  onOptions,
  onSearch,
  layerCount = 0,
  pins = [],
  onPin,
}: {
  structures: StructureRow[];
  pipes: PipeRow[];
  visible: (lineId: string) => boolean;
  layerKey: string;
  activeIds: string[];
  /** When set, the camera frames this line and the other runs are dimmed. */
  focusLine?: string;
  onPipe?: (id: string) => void;
  arcos?: Record<string, boolean>;
  onShowPlan?: () => void;
  optionsOpen?: boolean;
  onOptions?: () => void;
  onSearch?: () => void;
  layerCount?: number;
  pins?: { e: number; n: number; photoId: string }[];
  onPin?: (photoId: string) => void;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const pick = useRef(onPipe);
  pick.current = onPipe;
  const pinPick = useRef(onPin);
  pinPick.current = onPin;
  const pinKey = pins.map((pin) => `${pin.photoId}:${pin.e.toFixed(2)}:${pin.n.toFixed(2)}`).join('|');
  const activeKey = activeIds.join(',');
  const drapeMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const kick = useRef<(() => void) | null>(null);
  const rig = useRef<SceneRig | null>(null);
  const { fix } = useRover();
  const pose = useHeading();
  const navigate = useRef<(() => void) | null>(null);
  navigate.current = () => pose.setFollow(false);
  const [quality, setQuality] = useState<SceneQuality>(readQuality);
  const [qualitySlot, setQualitySlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    const placed = placedStructures(structures);
    if (placed.length === 0) return;
    let cancelled = false;
    let cleanup = () => {};

    void (async () => {
      const models = await loadModels();
      const RoomEnvironment = quality === 'high' ? (await import('three/addons/environments/RoomEnvironment.js')).RoomEnvironment : null;
      if (cancelled || !host.current) return;
      cleanup = mountScene(parent, {
        structures,
        pipes,
        visible,
        placed,
        models,
        activeKey,
        focusLine,
        planOpacity: 0.55,
        quality,
        arcos,
        RoomEnvironment,
        drapeMat,
        kick,
        pick,
        rig,
        pins,
        pinPick,
        navigate,
      });
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
    // planOpacity is applied live through drapeMat, so the scene is not rebuilt for the slider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structures, pipes, layerKey, activeKey, focusLine, quality, pinKey]);

  useLayoutEffect(() => {
    setQualitySlot(onShowPlan && optionsOpen ? document.getElementById('map-options-extra') : null);
  }, [onShowPlan, optionsOpen]);

  useEffect(() => {
    if (!pose.follow || fix.localE == null || fix.localN == null) return;
    rig.current?.focus(fix.localE, fix.localN, pose.headingUp ? pose.heading : null, fix.accuracy);
  }, [pose.follow, pose.headingUp, pose.heading, fix.localE, fix.localN, fix.accuracy]);

  function locate() {
    pose.setFollow(true);
    if (fix.localE != null && fix.localN != null) {
      rig.current?.focus(fix.localE, fix.localN, pose.headingUp ? pose.heading : null, fix.accuracy);
      return;
    }
    rig.current?.reset();
  }

  const qualityControl = (
    <div className="stack">
      <div className="seg" role="group" aria-label="3D quality">
        <button
          type="button"
          aria-checked={quality === 'high'}
          onClick={() => {
            setQuality('high');
            try { localStorage.setItem(QUALITY_KEY, 'high'); } catch { /* ignore */ }
          }}
        >
          High
        </button>
        <button
          type="button"
          aria-checked={quality === 'phone'}
          onClick={() => {
            setQuality('phone');
            try { localStorage.setItem(QUALITY_KEY, 'phone'); } catch { /* ignore */ }
          }}
        >
          Phone
        </button>
      </div>
      <p className="fine">High adds sky light and soft shadows. Phone keeps the baked look. Drag to orbit. Pinch to zoom.</p>
    </div>
  );

  return (
    <div className="map-frame">
      {onShowPlan && onOptions ? (
        <MapHud
          mode="3d"
          onMode={(next) => {
            if (next === '2d') onShowPlan();
            if (next === 'ground' && window.location.hash !== '#/project/3d-map') window.location.hash = '#/project/3d-map';
          }}
          onSearch={onSearch}
          layerCount={layerCount}
          optionsOpen={optionsOpen}
          onOptions={onOptions}
          onLocate={locate}
          locateLabel={fix.kind === 'off' ? 'Locate' : 'Rover'}
          onZoomIn={() => rig.current?.zoom(1)}
          onZoomOut={() => rig.current?.zoom(-1)}
          onReset={() => rig.current?.reset()}
          attribution={MAP_ATTRIBUTION}
        />
      ) : null}
      <div ref={host} className="site-3d" />
      <PoseChrome />
      {qualitySlot ? createPortal(qualityControl, qualitySlot) : null}
      {onShowPlan ? null : qualityControl}
    </div>
  );
}

function mountScene(
  parent: HTMLDivElement,
  input: {
    structures: StructureRow[];
    pipes: PipeRow[];
    visible: (lineId: string) => boolean;
    placed: StructureRow[];
    models: ModelSet;
    activeKey: string;
    focusLine?: string;
    planOpacity: number;
    quality: SceneQuality;
    arcos: Record<string, boolean>;
    RoomEnvironment: (new () => THREE.Scene) | null;
    drapeMat: { current: THREE.MeshStandardMaterial | null };
    kick: { current: (() => void) | null };
    pick: { current: ((id: string) => void) | undefined };
    rig: { current: SceneRig | null };
    pins: { e: number; n: number; photoId: string }[];
    pinPick: { current: ((id: string) => void) | undefined };
    navigate: { current: (() => void) | null };
  },
) {
  const { structures, pipes, visible, placed, models, activeKey, focusLine, quality } = input;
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
  const bg = getComputedStyle(parent).getPropertyValue('--bg').trim() || '#e7edf2';
  scene.background = new THREE.Color(bg);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 4000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  const high = quality === 'high';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 2 : 1.25));
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = high ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.05;
  parent.append(renderer.domElement);

  const sun = new THREE.DirectionalLight(0xfff4e5, 1.35);
  sun.position.set(60, 90, 40);
  sun.castShadow = high;
  sun.shadow.mapSize.set(512, 512);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 280;
  sun.shadow.camera.left = -120;
  sun.shadow.camera.right = 120;
  sun.shadow.camera.top = 120;
  sun.shadow.camera.bottom = -120;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xdbe7f5, 0x6b5a45, high ? 0.35 : 0.85));
  let environment: THREE.Texture | null = null;
  let pmrem: THREE.PMREMGenerator | null = null;
  if (high && input.RoomEnvironment) {
    pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromScene(new input.RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
  }

  const unitPipe = new THREE.CylinderGeometry(1, 1, 1, 12);
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const ribs = ribTexture();
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.42, metalness: 0.04, bumpMap: ribs, bumpScale: 0.08 });
  const rcpMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9, metalness: 0 });
  const hotMat = new THREE.MeshStandardMaterial({ color: 0xe4572e, roughness: 0.4 });
  const dimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.22, roughness: 0.8 });
  const trenchMat = new THREE.MeshStandardMaterial({ color: 0x6b5344, roughness: 1 });
  const meshes: THREE.Object3D[] = [];

  function place(e: number, n: number) {
    return planToScene(e, n, centreE, centreN);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const row of placed) {
    const spot = place(row.e as number, row.n as number);
    minX = Math.min(minX, spot.x);
    maxX = Math.max(maxX, spot.x);
    minZ = Math.min(minZ, spot.z);
    maxZ = Math.max(maxZ, spot.z);
  }

  let texture: THREE.Texture | null = null;
  const drapeMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: input.planOpacity, roughness: 1, depthWrite: false });
  if (models.ground) {
    const site = models.ground.clone(true);
    keepBake(site);
    site.rotation.y = groundYawRadians();
    const origin = planToScene(SHEET_ORIGIN_E, SHEET_ORIGIN_N, centreE, centreN);
    site.position.set(origin.x, 0, origin.z);
    scene.add(site);
    if (high) {
      const catcher = new THREE.Mesh(
        new THREE.PlaneGeometry(640, 520),
        new THREE.ShadowMaterial({ opacity: 0.28 }),
      );
      catcher.rotation.x = -Math.PI / 2;
      catcher.position.set(origin.x, 0.03, origin.z);
      catcher.receiveShadow = true;
      scene.add(catcher);
    }
  } else {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(80, maxX - minX + 40), Math.max(80, maxZ - minZ + 40)), new THREE.MeshStandardMaterial({ color: 0x8d9a78, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((minX + maxX) / 2, -0.25, (minZ + maxZ) / 2);
    ground.receiveShadow = true;
    scene.add(ground);
    input.drapeMat.current = drapeMaterial;
    const drape = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(40, maxX - minX + 16), Math.max(40, maxZ - minZ + 16)), drapeMaterial);
    drape.rotation.x = -Math.PI / 2;
    drape.position.set((minX + maxX) / 2, -0.06, (minZ + maxZ) / 2);
    drape.receiveShadow = true;
    scene.add(drape);
    texture = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}plans/earthworks-bands.png`, (loaded) => {
      loaded.colorSpace = THREE.SRGBColorSpace;
      drapeMaterial.map = loaded;
      drapeMaterial.needsUpdate = true;
      kickFrame();
    });
    texture.colorSpace = THREE.SRGBColorSpace;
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
    const radius = pipeRadiusMetres(pipe.diameter);
    const onRun = !focusLine || pipe.line === focusLine;
    const pp = isPp(pipe.material);
    const model = pp ? models.pp : isRcp(pipe.material) ? models.rcp : models.pp;
    const material = !onRun ? dimMat : activeKey.split(',').includes(pipe.id) ? hotMat : pp ? pipeMat : isRcp(pipe.material) ? rcpMat : pipeMat;
    const direction = end.clone().sub(start).normalize();
    const mesh = model ? bakedPipe(model, pipeModelScale(pipe.diameter, length), !onRun) : new THREE.Mesh(unitPipe, material);
    if (model) {
      mesh.position.copy(start);
    } else {
      mesh.scale.set(radius, length, radius);
      mesh.position.copy(start).lerp(end, 0.5);
    }
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    mesh.userData.pipeId = pipe.id;
    mesh.castShadow = high && onRun;
    scene.add(mesh);
    meshes.push(mesh);

    if (!model && focusLine && pipe.line === focusLine) {
      const flat = end.clone().sub(start);
      flat.y = 0;
      if (flat.length() > 0.2) {
        const trench = new THREE.Mesh(unitBox, trenchMat);
        trench.scale.set(0.62, 0.18, Math.max(0.4, flat.length() - 1.4));
        trench.position.copy(start).lerp(end, 0.5);
        trench.position.y = -0.08;
        trench.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), flat.normalize());
        trench.receiveShadow = true;
        scene.add(trench);
      }
    }
  }

  for (const row of placed) {
    if (!visible(row.line)) continue;
    const top = height(row.surface, 0);
    const bottom = height(row.invert, -1.2);
    const depth = Math.max(0.6, top - bottom);
    const kind = pitKind(row);
    const onRun = !focusLine || row.line === focusLine;
    const spot = place(row.e as number, row.n as number);
    const model = models[kind === 'manhole' ? 'manhole' : kind === 'grate' ? 'grate' : kind === 'headwall' ? 'headwall' : 'inlet'];
    const mesh = model ? bakedPit(model, !onRun) : chamberGroup(kind, depth, !onRun);
    mesh.position.set(spot.x, model ? top : bottom + depth / 2, spot.z);
    mesh.castShadow = high;
    scene.add(mesh);
    meshes.push(mesh);
    const label = labelSprite(row.id);
    label.position.set(spot.x, top + 1.6, spot.z);
    scene.add(label);
  }

  for (const pin of input.pins) {
    const spot = place(pin.e, pin.n);
    const mesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.6, 8),
      new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0xc2410c, emissiveIntensity: 0.4 }),
    );
    mesh.position.set(spot.x, 1.1, spot.z);
    mesh.name = 'photo-pin';
    mesh.userData.photoId = pin.photoId;
    scene.add(mesh);
    meshes.push(mesh);
  }

  const designDatum = 69.5;
  const show = (id: string) => input.arcos[id] === true;
  function lineOf(points: { e: number; n: number; y: number }[], color: number) {
    if (points.length < 2) return;
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => {
      const spot = place(point.e, point.n);
      return new THREE.Vector3(spot.x, point.y, spot.z);
    }));
    scene.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color })));
  }
  if (show('control')) {
    for (const line of controlStrings()) {
      lineOf(line.points.map((point) => ({ e: point.e, n: point.n, y: point.rl == null ? 0.4 : point.rl - designDatum })), 0x111827);
    }
  }
  if (show('design') || show('cutfill')) {
    for (const id of new Set(designSamples().map((sample) => sample.id))) {
      const samples = designSamples().filter((sample) => sample.id === id);
      for (let index = 1; index < samples.length; index += 1) {
        const sample = samples[index]!;
        const previous = samples[index - 1]!;
        const cut = sample.cutFill != null && sample.cutFill < 0;
        if (show('design')) lineOf([{ e: previous.e, n: previous.n, y: previous.design - designDatum }, { e: sample.e, n: sample.n, y: sample.design - designDatum }], 0x1d4ed8);
        if (show('cutfill')) lineOf([{ e: previous.e, n: previous.n, y: 0.15 }, { e: sample.e, n: sample.n, y: 0.15 }], cut ? 0xc2410c : 0x2563eb);
      }
    }
  }
  if (show('paving')) {
    for (const run of pavingRuns()) {
      lineOf(run.points.map((point) => ({ ...point, y: 0.08 })), run.kind === 'driveway' ? 0xca8a04 : 0x57534e);
    }
  }
  if (show('walls')) {
    for (const wall of retainingWalls()) {
      lineOf(wall.points.map((point) => ({ ...point, y: 0.6 })), 0x78716c);
    }
  }
  if (show('pads')) {
    for (const pad of buildingPads()) {
      const spot = place(pad.e + pad.w / 2, pad.n + pad.h / 2);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(pad.w, 0.25, pad.h),
        new THREE.MeshStandardMaterial({ color: pad.note ? 0xb91c1c : 0xd6d3d1, transparent: true, opacity: 0.55 }),
      );
      box.position.set(spot.x, (pad.ffl ?? designDatum) - designDatum, spot.z);
      scene.add(box);
    }
  }
  if (show('gaps')) {
    for (const gap of stormwaterGaps()) {
      for (const point of gap.points) {
        const spot = place(point.e, point.n);
        const mark = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
        mark.position.set(spot.x, 0.5, spot.z);
        scene.add(mark);
      }
    }
  }

  const framed = focusLine ? placed.filter((row) => row.line === focusLine) : placed;
  const frameRows = framed.length ? framed : placed;
  let fMinX = Infinity;
  let fMaxX = -Infinity;
  let fMinZ = Infinity;
  let fMaxZ = -Infinity;
  for (const row of frameRows) {
    const spot = place(row.e as number, row.n as number);
    fMinX = Math.min(fMinX, spot.x);
    fMaxX = Math.max(fMaxX, spot.x);
    fMinZ = Math.min(fMinZ, spot.z);
    fMaxZ = Math.max(fMaxZ, spot.z);
  }
  const siteMid = new THREE.Vector3((fMinX + fMaxX) / 2, 0, (fMinZ + fMaxZ) / 2);
  const aimRow = frameRows[Math.floor(frameRows.length / 2)] ?? frameRows[0];
  const aimSpot = aimRow ? place(aimRow.e as number, aimRow.n as number) : { x: siteMid.x, z: siteMid.z };
  const mid = focusLine ? new THREE.Vector3(aimSpot.x, 0.4, aimSpot.z) : siteMid;
  const span = Math.max(16, fMaxX - fMinX, fMaxZ - fMinZ);
  const wide = new THREE.Vector3(siteMid.x + span * 0.15, span * 0.72, siteMid.z + span * 0.95);
  const goal = focusLine ? new THREE.Vector3(mid.x + 5, 6.2, mid.z + 8) : wide;
  const startPos = focusLine ? wide : new THREE.Vector3(siteMid.x, span * 1.35, siteMid.z + span * 1.55);
  camera.position.copy(startPos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(mid);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.7;
  controls.panSpeed = 0.8;
  controls.touches.ONE = THREE.TOUCH.ROTATE;
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.minDistance = 1.2;
  controls.addEventListener('start', () => input.navigate.current?.());
  controls.maxDistance = span * 4;

  const started = performance.now();
  let intro = true;
  controls.addEventListener('start', () => {
    intro = false;
  });

  const ray = new THREE.Raycaster();
  function tap(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(new THREE.Vector2(x, y), camera);
    const hit = ray.intersectObjects(meshes, true)[0];
    const photoId = hit ? photoIdOf(hit.object) : undefined;
    if (photoId) {
      input.pinPick.current?.(photoId);
      return;
    }
    const id = hit ? pipeIdOf(hit.object) : undefined;
    if (id) input.pick.current?.(id);
  }
  renderer.domElement.addEventListener('pointerup', tap);

  let raf = 0;
  function kickFrame() {
    if (!raf) raf = requestAnimationFrame(pump);
  }
  function pump() {
    raf = 0;
    if (intro) {
      const t = Math.min(1, (performance.now() - started) / 520);
      const eased = t * t * (3 - 2 * t);
      camera.position.lerpVectors(startPos, goal, eased);
      if (t >= 1) intro = false;
    }
    const moving = controls.update();
    renderer.render(scene, camera);
    if (intro || moving) kickFrame();
  }
  input.kick.current = kickFrame;
  input.rig.current = {
    zoom(direction) {
      intro = false;
      const offset = camera.position.clone().sub(controls.target);
      const next = THREE.MathUtils.clamp(offset.length() * (direction > 0 ? 0.78 : 1.28), controls.minDistance, controls.maxDistance);
      if (offset.length() < 0.01) return;
      offset.setLength(next);
      camera.position.copy(controls.target).add(offset);
      kickFrame();
    },
    reset() {
      intro = false;
      camera.position.copy(goal);
      controls.target.copy(mid);
      kickFrame();
    },
    focus(e, n, heading = null, accuracy = null) {
      intro = false;
      const spot = place(e, n);
      controls.target.set(spot.x, 0.6, spot.z);
      const off = headingCameraOffset(heading, 18, 12);
      camera.position.set(spot.x + off.x, off.y, spot.z + off.z);
      const radius = accuracy != null && accuracy > 0 ? accuracy : 0.35;
      let ring = scene.getObjectByName('accuracy-ring') as THREE.Mesh | undefined;
      if (!ring) {
        ring = new THREE.Mesh(
          new THREE.RingGeometry(0.92, 1, 40),
          new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
        );
        ring.name = 'accuracy-ring';
        ring.rotation.x = -Math.PI / 2;
        scene.add(ring);
      }
      ring.scale.set(radius, radius, radius);
      ring.position.set(spot.x, 0.15, spot.z);
      ring.visible = true;
      kickFrame();
    },
  };
  function resizeScene() {
    const width = parent.clientWidth || 320;
    const heightPx = parent.clientHeight || 420;
    camera.aspect = width / Math.max(1, heightPx);
    camera.updateProjectionMatrix();
    renderer.setSize(width, heightPx, false);
    kickFrame();
  }
  const observer = new ResizeObserver(() => resizeScene());
  observer.observe(parent);
  resizeScene();

  return () => {
    observer.disconnect();
    input.kick.current = null;
    input.rig.current = null;
    input.drapeMat.current = null;
    cancelAnimationFrame(raf);
    renderer.domElement.removeEventListener('pointerup', tap);
    controls.dispose();
    renderer.dispose();
    ribs.dispose();
    texture?.dispose();
    environment?.dispose();
    pmrem?.dispose();
    scene.traverse((object) => {
      if (object instanceof THREE.Sprite) {
        object.material.map?.dispose();
        object.material.dispose();
      }
      if (object instanceof THREE.Mesh) {
        if (object.geometry !== unitPipe && object.geometry !== unitBox) object.geometry.dispose();
        const material = object.material;
        const list = Array.isArray(material) ? material : [material];
        for (const item of list) {
          if (item !== pipeMat && item !== rcpMat && item !== hotMat && item !== dimMat && item !== trenchMat && item !== drapeMaterial) item.dispose();
        }
      }
    });
    unitPipe.dispose();
    unitBox.dispose();
    pipeMat.dispose();
    rcpMat.dispose();
    hotMat.dispose();
    dimMat.dispose();
    trenchMat.dispose();
    drapeMaterial.dispose();
    renderer.domElement.remove();
  };
}

async function loadModels(): Promise<ModelSet> {
  const out: ModelSet = {};
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { DRACOLoader } = await import('three/addons/loaders/DRACOLoader.js');
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  await Promise.all(
    (Object.keys(MODEL_NAMES) as (keyof typeof MODEL_NAMES)[]).map(async (key) => {
      const group = await tryGlb(loader, `${import.meta.env.BASE_URL}models/${MODEL_NAMES[key]}`);
      if (group) out[key] = group;
    }),
  );
  draco.dispose();
  return out;
}

async function tryGlb(loader: { parse: (data: ArrayBuffer, path: string, onLoad: (gltf: { scene: THREE.Group }) => void, onError: () => void) => void }, url: string): Promise<THREE.Group | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? '';
    if (type.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 12) return null;
    return await new Promise((resolve) => {
      loader.parse(buf, '', (gltf) => resolve(gltf.scene), () => resolve(null));
    });
  } catch {
    return null;
  }
}

function bakedPipe(source: THREE.Group, scale: { x: number; y: number; z: number }, dim: boolean) {
  const clone = source.clone(true);
  keepBake(clone);
  clone.scale.set(scale.x, scale.y, scale.z);
  if (dim) fadeClone(clone);
  return clone;
}

function bakedPit(source: THREE.Group, dim: boolean) {
  const clone = source.clone(true);
  keepBake(clone);
  if (dim) fadeClone(clone);
  return clone;
}

function keepBake(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) material.toneMapped = false;
  });
}

function fadeClone(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const source = object.material;
    const material = (Array.isArray(source) ? source[0] : source).clone();
    material.transparent = true;
    material.opacity = 0.28;
    object.material = material;
  });
}

function photoIdOf(object: THREE.Object3D): string | undefined {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData.photoId) return String(current.userData.photoId);
    current = current.parent;
  }
  return undefined;
}

function pipeIdOf(object: THREE.Object3D): string | undefined {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData.pipeId) return String(current.userData.pipeId);
    current = current.parent;
  }
  return undefined;
}

function isPp(material: string) {
  return /pp|sn\s*8|pvc|poly/i.test(material);
}

function isRcp(material: string) {
  return /rcp|concrete|\brc\b/i.test(material);
}

function ribTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#6b7280';
    context.fillRect(0, 0, 16, 64);
    context.fillStyle = '#e5e7eb';
    for (let y = 0; y < 64; y += 8) context.fillRect(0, y, 16, 3);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 6);
  return texture;
}

function chamberGroup(kind: ReturnType<typeof pitKind>, depth: number, dim: boolean) {
  const group = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({
    color: dim ? 0x94a3b8 : 0xc4beb4,
    roughness: 0.92,
    transparent: dim,
    opacity: dim ? 0.28 : 1,
  });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.45, metalness: 0.35, transparent: dim, opacity: dim ? 0.28 : 1 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 1, transparent: dim, opacity: dim ? 0.28 : 1 });
  const wall = 0.12;
  if (kind === 'manhole') {
    const outer = 0.525;
    group.add(new THREE.Mesh(new THREE.CylinderGeometry(outer, outer, depth, 16, 1, true), concrete));
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(outer * 0.9, outer * 0.9, 0.05, 16), iron);
    lid.position.y = depth / 2;
    group.add(lid);
    const bench = new THREE.Mesh(new THREE.CylinderGeometry(outer - wall, (outer - wall) * 0.35, 0.2, 12), benchMat);
    bench.position.y = -depth / 2 + 0.12;
    group.add(bench);
    return group;
  }
  const width = kind === 'double' ? 1.8 : kind === 'headwall' ? 1.5 : 0.9;
  const length = kind === 'grate' ? 0.45 : kind === 'headwall' ? 0.4 : kind === 'double' ? 0.9 : 0.6;
  const body = kind === 'headwall' ? Math.min(depth, 0.9) : depth;
  const sides: [number, number, number, number, number, number][] = [
    [width, body, wall, 0, 0, length / 2],
    [width, body, wall, 0, 0, -length / 2],
    [wall, body, length, width / 2, 0, 0],
    [wall, body, length, -width / 2, 0, 0],
  ];
  for (const [w, h, d, x, y, z] of sides) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concrete);
    panel.position.set(x, y, z);
    group.add(panel);
  }
  const lid = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.04, length * 0.72), iron);
  lid.position.y = body / 2;
  group.add(lid);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, width - wall * 2), 0.16, Math.max(0.12, (length - wall * 2) * 0.5)), benchMat);
  bench.position.set(0, -body / 2 + 0.1, (length - wall * 2) * 0.12);
  group.add(bench);
  return group;
}

function labelSprite(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#0f2744';
    context.font = 'bold 36px sans-serif';
    context.textAlign = 'center';
    context.fillText(text, 128, 44);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.2, 0.55, 1);
  return sprite;
}
