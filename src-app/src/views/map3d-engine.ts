import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { isTap } from '../lib/site3d.ts';
import { headingCameraOffset } from '../lib/mappose.ts';
import {
  classifyNode,
  toScene,
  type ClassifiedNode,
  type JobGraphics,
  type MapLayers,
  type TinMesh,
} from '../lib/map3d.ts';

export type MapPick = { kind: 'pit' | 'pipe' | 'photo'; id: string; extras?: Record<string, unknown> };

export type JobMapHandle = {
  setGraphics: (graphics: JobGraphics) => void;
  setLayers: (layers: MapLayers) => void;
  setExaggeration: (value: number) => void;
  setImagery: (texture: THREE.Texture | null, project: ((e: number, n: number) => { u: number; v: number }) | null) => void;
  setPhotos: (pins: { id: string; e: number; n: number }[]) => void;
  setGps: (point: { e: number; n: number; accuracy?: number | null } | null) => void;
  poseAt: (e: number, n: number, heading: number | null) => void;
  loadModel: (url: string) => Promise<'shown' | 'fallback'>;
  clearModel: () => void;
  reset: () => void;
  zoom: (direction: 1 | -1) => void;
  focusLocal: (e: number, n: number) => void;
  dispose: () => void;
};

type SavedMaterial = { transparent: boolean; opacity: number; depthWrite: boolean };

const UP = new THREE.Vector3(0, 1, 0);

export function mountJobMap(
  host: HTMLElement,
  hooks: { onPick: (pick: MapPick | null) => void; reducedMotion: boolean; onNavigate?: () => void },
): JobMapHandle {
  const phone = window.matchMedia('(max-width: 800px), (pointer: coarse)').matches;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc5d5e4);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.08, 8000);
  const renderer = new THREE.WebGLRenderer({
    antialias: !phone,
    alpha: false,
    powerPreference: 'low-power',
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = phone ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.15 : 1.5));
  renderer.domElement.className = 'job-map-canvas';
  renderer.domElement.dataset.testid = 'job-map-canvas';
  renderer.domElement.setAttribute('aria-label', '3D map of the job');
  renderer.domElement.style.touchAction = 'none';
  host.append(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = 'job-map-labels';
  host.append(labels.domElement);

  scene.add(new THREE.HemisphereLight(0xe7f2ff, 0x8d7a62, phone ? 1.15 : 0.85));
  const sun = new THREE.DirectionalLight(0xfff4e0, phone ? 1.1 : 1.45);
  sun.position.set(120, 180, 60);
  scene.add(sun);

  const content = new THREE.Group();
  scene.add(content);
  const generated = new THREE.Group();
  const photos = new THREE.Group();
  const gps = new THREE.Group();
  content.add(generated, photos, gps);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !hooks.reducedMotion;
  controls.dampingFactor = 0.12;
  controls.rotateSpeed = phone ? 0.7 : 0.85;
  controls.zoomSpeed = 0.85;
  controls.maxPolarAngle = Math.PI * 0.55;
  controls.minDistance = 2;
  controls.maxDistance = 2500;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  let graphics: JobGraphics | null = null;
  let layers: MapLayers = { existing: true, design: true, imagery: true, photos: true, finished: false, finishedClear: true };
  let exaggeration = 1;
  let modelRoot: THREE.Object3D | null = null;
  let modelToken = 0;
  let imageryTexture: THREE.Texture | null = null;
  let imageryProject: ((e: number, n: number) => { u: number; v: number }) | null = null;
  let frames = 2;
  let disposed = false;
  const pickables: THREE.Object3D[] = [];
  const clock = { id: 0 };

  let fitted = false;
  let imageryMesh: THREE.Mesh | null = null;
  let existingMesh: THREE.Mesh | null = null;
  let designMesh: THREE.Mesh | null = null;

  function wake() {
    frames = 12;
  }

  function resize() {
    const width = host.clientWidth || 320;
    const height = host.clientHeight || 320;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    labels.setSize(width, height);
    wake();
  }

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(host);
  resize();

  function worldOf(e: number, n: number, rl: number): THREE.Vector3 {
    const frame = graphics?.frame ?? { originE: 0, originN: 0, datum: 0 };
    const local = toScene(e, n, rl, frame);
    return new THREE.Vector3(local.x, local.y * content.scale.y, local.z);
  }

  function applyScale() {
    content.scale.y = exaggeration;
    wake();
  }

  function disposeObject(object: THREE.Object3D) {
    object.traverse((child) => {
      const drawn = child as THREE.Mesh;
      drawn.geometry?.dispose();
      const material = drawn.material;
      if (!material) return;
      const materials = Array.isArray(material) ? material : [material];
      for (const item of materials) item.dispose();
    });
  }

  function clearGroup(group: THREE.Group, keepMaterial = false) {
    for (const child of [...group.children]) {
      group.remove(child);
      if (!keepMaterial) disposeObject(child);
    }
  }

  function tinGeometry(tin: TinMesh, project: ((e: number, n: number) => { u: number; v: number }) | null): THREE.BufferGeometry {
    const frame = graphics?.frame ?? { originE: 0, originN: 0, datum: 0 };
    const positions: number[] = [];
    const uvs: number[] = [];
    for (const point of tin.points) {
      const local = toScene(point.e, point.n, point.z, frame);
      positions.push(local.x, local.y, local.z);
      const uv = project?.(point.e, point.n) ?? { u: 0, v: 0 };
      uvs.push(uv.u, uv.v);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(tin.triangles.flat());
    geometry.computeVertexNormals();
    return geometry;
  }

  function addTube(
    run: { e0: number; n0: number; z0: number; e1: number; n1: number; z1: number; kind: 'above' | 'below' | 'unknown' },
    radius: number,
    colour: number,
    id: string,
  ) {
    const frame = graphics?.frame;
    if (!frame) return;
    const start = new THREE.Vector3().copy(toVector(toScene(run.e0, run.n0, run.z0, frame)));
    const end = new THREE.Vector3().copy(toVector(toScene(run.e1, run.n1, run.z1, frame)));
    const direction = end.clone().sub(start);
    const length = direction.length();
    if (length < 0.04) return;
    const faint = run.kind === 'below';
    const geometry = new THREE.CylinderGeometry(radius, radius, length, phone ? 6 : 8, 1, false);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshLambertMaterial({ color: colour, transparent: true, opacity: faint ? 0.28 : 1, depthWrite: !faint }),
    );
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
    mesh.renderOrder = faint ? 1 : 5;
    mesh.name = `line_${id}`;
    mesh.userData = { kind: 'pipe', id };
    generated.add(mesh);
    pickables.push(mesh);
    const spine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([start, end]),
      new THREE.LineBasicMaterial({ color: colour }),
    );
    spine.name = `line_${id}`;
    spine.userData = { kind: 'pipe', id };
    spine.renderOrder = 4;
    generated.add(spine);
    pickables.push(spine);
  }

  function rebuildGenerated(fit: boolean) {
    pickables.length = 0;
    clearGroup(generated);
    existingMesh = null;
    designMesh = null;
    imageryMesh = null;
    if (!graphics) return;
    const frame = graphics.frame;
    for (const pit of graphics.pits) {
      const foot = pit.shape === 'cylinder'
        ? new THREE.CylinderGeometry(pit.radius, pit.radius, Math.max(0.15, pit.top - pit.base), phone ? 8 : 12)
        : new THREE.BoxGeometry(pit.w, Math.max(0.15, pit.top - pit.base), pit.d);
      const mesh = new THREE.Mesh(foot, new THREE.MeshLambertMaterial({ color: pit.colour }));
      const mid = toScene(pit.e, pit.n, (pit.base + pit.top) / 2, frame);
      mesh.position.set(mid.x, mid.y, mid.z);
      mesh.name = `pit_${pit.id}`;
      mesh.userData = { kind: 'pit', id: pit.id };
      generated.add(mesh);
      pickables.push(mesh);
      const label = document.createElement('div');
      label.className = 'job-map-label';
      label.textContent = pit.id;
      const tag = new CSS2DObject(label);
      const top = toScene(pit.e, pit.n, pit.top, frame);
      tag.position.set(top.x, top.y + 0.35, top.z);
      generated.add(tag);
    }
    for (const pipe of graphics.pipes) {
      for (const run of pipe.runs) addTube(run, pipe.radius, pipe.colour, pipe.id);
    }
    if (graphics.existing) {
      existingMesh = new THREE.Mesh(
        tinGeometry(graphics.existing, imageryProject),
        surfaceMaterial(0x7d8b62, imageryTexture, 0.72),
      );
      existingMesh.name = 'terrain_existing';
      existingMesh.renderOrder = 2;
      generated.add(existingMesh);
    } else if (imageryTexture && imageryProject) {
      imageryMesh = flatImagery(graphics, imageryTexture, imageryProject);
      if (imageryMesh) generated.add(imageryMesh);
    }
    if (graphics.design) {
      designMesh = new THREE.Mesh(tinGeometry(graphics.design, null), surfaceMaterial(0x3b82f6, null, 0.28));
      designMesh.name = 'surface_design';
      designMesh.renderOrder = 3;
      generated.add(designMesh);
    }
    if (!graphics.existing && !imageryMesh) {
      const pad = flatPad(graphics);
      if (pad) generated.add(pad);
    }
    generated.visible = modelRoot == null;
    applyLayerVisibility();
    if (fit || !fitted) {
      frameContent();
      fitted = true;
    }
    wake();
  }

  function applyLayerVisibility() {
    if (existingMesh) {
      existingMesh.visible = layers.existing;
      const material = existingMesh.material as THREE.MeshLambertMaterial;
      if (layers.imagery && imageryTexture && imageryProject && graphics?.existing) {
        material.map = imageryTexture;
        material.color.setHex(0xffffff);
        material.opacity = 0.9;
      } else {
        material.map = null;
        material.color.setHex(0x7d8b62);
        material.opacity = 0.4;
      }
      material.needsUpdate = true;
    }
    if (designMesh) designMesh.visible = layers.design;
    if (imageryMesh) imageryMesh.visible = layers.imagery;
    photos.visible = layers.photos;
    if (modelRoot) {
      setNodeVisible(modelRoot, 'existing', layers.existing);
      setNodeVisible(modelRoot, 'design', layers.design);
      setFinished(modelRoot, layers.finished, layers.finishedClear);
    }
    wake();
  }

  function workBox() {
    const box = new THREE.Box3();
    for (const object of pickables) box.expandByObject(object);
    if (box.isEmpty()) box.setFromObject(generated);
    return box;
  }

  function frameContent() {
    const box = workBox();
    if (box.isEmpty()) return;
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 12);
    controls.target.copy(centre);
    camera.position.set(centre.x + span * 0.42, centre.y + span * 0.38, centre.z + span * 0.52);
    camera.near = Math.max(0.05, span / 800);
    camera.far = Math.max(span * 40, 800);
    camera.updateProjectionMatrix();
    controls.update();
  }

  const raycaster = new THREE.Raycaster();
  raycaster.params.Line.threshold = 1.2;
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  let downAt = 0;

  function onPointerDown(event: PointerEvent) {
    downX = event.clientX;
    downY = event.clientY;
    downAt = performance.now();
  }

  function onPointerUp(event: PointerEvent) {
    if (!isTap(event.clientX - downX, event.clientY - downY, performance.now() - downAt)) return;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const root = modelRoot ?? generated;
    const hits = raycaster.intersectObject(root, true);
    for (const hit of hits) {
      const feature = featureOf(hit.object);
      if (!feature) continue;
      if (feature.kind === 'buildings' || feature.kind === 'landscape' || feature.kind === 'existing' || feature.kind === 'design') continue;
      if (feature.kind === 'pit' || feature.kind === 'pipe') {
        hooks.onPick({ kind: feature.kind, id: feature.id, extras: feature.extras });
        return;
      }
    }
    const photoHits = raycaster.intersectObject(photos, true);
    for (const hit of photoHits) {
      const id = hit.object.userData.id;
      if (typeof id === 'string') {
        hooks.onPick({ kind: 'photo', id });
        return;
      }
    }
    hooks.onPick(null);
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  controls.addEventListener('change', wake);
  controls.addEventListener('start', () => hooks.onNavigate?.());

  function tick() {
    if (disposed) return;
    clock.id = requestAnimationFrame(tick);
    const moving = controls.update();
    if (frames > 0 || moving) {
      cullLabels(modelRoot ?? generated, camera, host.clientWidth, host.clientHeight);
      renderer.render(scene, camera);
      labels.render(scene, camera);
      if (!moving) frames -= 1;
    }
  }
  tick();

  return {
    setGraphics(next) {
      const samePlace = graphics != null && graphics.frame.originE === next.frame.originE && graphics.pits.length === next.pits.length;
      graphics = next;
      rebuildGenerated(!samePlace);
    },
    setLayers(next) {
      layers = next;
      applyLayerVisibility();
    },
    setExaggeration(value) {
      exaggeration = value;
      applyScale();
    },
    setImagery(texture, project) {
      imageryTexture = texture;
      imageryProject = project;
      if (graphics) rebuildGenerated(false);
    },
    setPhotos(pins) {
      clearGroup(photos);
      if (!graphics) return;
      for (const pin of pins) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 10, 8),
          new THREE.MeshLambertMaterial({ color: 0xf97316 }),
        );
        const local = toScene(pin.e, pin.n, graphics.frame.datum + 1.6, graphics.frame);
        mesh.position.set(local.x, local.y, local.z);
        mesh.userData = { kind: 'photo', id: pin.id };
        photos.add(mesh);
      }
      photos.visible = layers.photos;
      wake();
    },
    setGps(point) {
      clearGroup(gps);
      if (!point || !graphics) return;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 4, 8),
        new THREE.MeshLambertMaterial({ color: 0x2563eb }),
      );
      const local = toScene(point.e, point.n, graphics.frame.datum + 2, graphics.frame);
      pole.position.set(local.x, local.y, local.z);
      gps.add(pole);
      if (point.accuracy != null && point.accuracy > 0) {
        const radius = Math.max(0.2, point.accuracy);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(radius * 0.92, radius, 40),
          new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
        );
        ring.rotation.x = -Math.PI / 2;
        const ringLocal = toScene(point.e, point.n, graphics.frame.datum + 0.2, graphics.frame);
        ring.position.set(ringLocal.x, ringLocal.y, ringLocal.z);
        gps.add(ring);
      }
      wake();
    },
    poseAt(e, n, heading) {
      const point = worldOf(e, n, graphics?.frame.datum ?? 0);
      const dist = Math.min(80, Math.max(16, camera.position.distanceTo(controls.target) || 24));
      controls.target.set(point.x, point.y + 1.5, point.z);
      const off = headingCameraOffset(heading, dist, dist * 0.55);
      camera.position.set(point.x + off.x, point.y + off.y, point.z + off.z);
      controls.update();
      wake();
    },
    async loadModel(url) {
      const token = ++modelToken;
      try {
        const gltf = await loadJobModel(url);
        if (disposed || token !== modelToken) {
          disposeObject(gltf.scene);
          return 'fallback';
        }
        if (modelRoot) {
          content.remove(modelRoot);
          disposeObject(modelRoot);
        }
        placeJobModel(gltf.scene, graphics?.frame ?? { originE: 0, originN: 0, datum: 0 });
        modelRoot = gltf.scene;
        content.add(modelRoot);
        generated.visible = false;
        applyLayerVisibility();
        labelModelPits(modelRoot);
        const box = new THREE.Box3().setFromObject(modelRoot);
        if (!box.isEmpty()) {
          const centre = box.getCenter(new THREE.Vector3());
          const span = Math.max(box.getSize(new THREE.Vector3()).length(), 12);
          controls.target.copy(centre);
          camera.position.set(centre.x + span * 0.45, centre.y + span * 0.3, centre.z + span * 0.5);
          controls.update();
        }
        wake();
        return 'shown';
      } catch {
        if (token === modelToken) {
          generated.visible = true;
          wake();
        }
        return 'fallback';
      }
    },
    clearModel() {
      modelToken += 1;
      if (modelRoot) {
        content.remove(modelRoot);
        disposeObject(modelRoot);
        modelRoot = null;
      }
      generated.visible = true;
      wake();
    },
    reset() {
      if (modelRoot) {
        const box = new THREE.Box3().setFromObject(modelRoot);
        if (!box.isEmpty()) {
          const centre = box.getCenter(new THREE.Vector3());
          const span = Math.max(box.getSize(new THREE.Vector3()).length(), 12);
          controls.target.copy(centre);
          camera.position.set(centre.x + span * 0.38, centre.y + span * 0.28, centre.z + span * 0.46);
          camera.near = Math.max(0.05, span / 800);
          camera.far = span * 40;
          camera.updateProjectionMatrix();
          controls.update();
        }
      } else {
        frameContent();
      }
      wake();
    },
    zoom(direction) {
      const offset = camera.position.clone().sub(controls.target);
      const next = direction > 0 ? 0.8 : 1.25;
      offset.multiplyScalar(next);
      if (offset.length() < controls.minDistance) offset.setLength(controls.minDistance);
      camera.position.copy(controls.target).add(offset);
      wake();
    },
    focusLocal(e, n) {
      const point = worldOf(e, n, graphics?.frame.datum ?? 0);
      controls.target.set(point.x, point.y + 2, point.z);
      camera.position.set(point.x + 18, point.y + 14, point.z + 18);
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(clock.id);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      clearGroup(generated);
      clearGroup(photos);
      clearGroup(gps);
      if (modelRoot) disposeObject(modelRoot);
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}

function cullLabels(group: THREE.Object3D, camera: THREE.Camera, width: number, height: number) {
  group.updateWorldMatrix(true, true);
  const seen: { x: number; y: number }[] = [];
  const point = new THREE.Vector3();
  group.traverse((object) => {
    if (!(object instanceof CSS2DObject)) return;
    const tag = object;
    point.setFromMatrixPosition(tag.matrixWorld).project(camera);
    const x = (point.x * 0.5 + 0.5) * width;
    const y = (-point.y * 0.5 + 0.5) * height;
    const off = point.z < -1 || point.z > 1 || x < -20 || y < -20 || x > width + 20 || y > height + 20;
    const crowded = !off && seen.some((spot) => Math.hypot(spot.x - x, spot.y - y) < 26);
    tag.element.style.visibility = off || crowded ? 'hidden' : 'visible';
    if (!off && !crowded) seen.push({ x, y });
  });
}

function toVector(point: { x: number; y: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(point.x, point.y, point.z);
}

function surfaceMaterial(colour: number, map: THREE.Texture | null, opacity: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    color: map ? 0xffffff : colour,
    map,
    transparent: true,
    opacity: map ? Math.max(opacity, 0.86) : opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function flatPad(graphics: JobGraphics): THREE.Mesh | null {
  if (graphics.pits.length === 0) return null;
  const box = boundsOf(graphics);
  const width = Math.max(12, box.maxE - box.minE);
  const depth = Math.max(12, box.maxN - box.minN);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshLambertMaterial({ color: 0x8d947c }));
  const midE = (box.minE + box.maxE) / 2;
  const midN = (box.minN + box.maxN) / 2;
  const local = toScene(midE, midN, graphics.frame.datum - 0.05, graphics.frame);
  mesh.position.set(local.x, local.y, local.z);
  mesh.rotation.x = -Math.PI / 2;
  mesh.name = 'terrain_existing';
  return mesh;
}

function flatImagery(
  graphics: JobGraphics,
  texture: THREE.Texture,
  project: (e: number, n: number) => { u: number; v: number },
): THREE.Mesh | null {
  if (graphics.pits.length === 0) return null;
  const box = boundsOf(graphics);
  const corners = [
    { e: box.minE, n: box.maxN },
    { e: box.maxE, n: box.maxN },
    { e: box.minE, n: box.minN },
    { e: box.maxE, n: box.minN },
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const corner of corners) {
    const local = toScene(corner.e, corner.n, graphics.frame.datum - 0.04, graphics.frame);
    positions.push(local.x, local.y, local.z);
    const uv = project(corner.e, corner.n);
    uvs.push(uv.u, uv.v);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, surfaceMaterial(0xffffff, texture, 1));
  const material = mesh.material as THREE.MeshLambertMaterial;
  material.transparent = false;
  material.opacity = 1;
  material.depthWrite = true;
  mesh.name = 'terrain_existing';
  return mesh;
}

function boundsOf(graphics: JobGraphics): { minE: number; maxE: number; minN: number; maxN: number } {
  let minE = Infinity;
  let maxE = -Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  for (const pit of graphics.pits) {
    minE = Math.min(minE, pit.e);
    maxE = Math.max(maxE, pit.e);
    minN = Math.min(minN, pit.n);
    maxN = Math.max(maxN, pit.n);
  }
  const padE = Math.max(20, (maxE - minE) * 0.08);
  const padN = Math.max(20, (maxN - minN) * 0.08);
  return { minE: minE - padE, maxE: maxE + padE, minN: minN - padN, maxN: maxN + padN };
}

function featureOf(object: THREE.Object3D): (ClassifiedNode & { extras?: Record<string, unknown> }) | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    const data = current.userData as { kind?: string; id?: string };
    if ((data.kind === 'pit' || data.kind === 'pipe') && typeof data.id === 'string' && data.id) {
      return { kind: data.kind, id: data.id, extras: plainExtras(current.userData) };
    }
    const named = current.name ? classifyNode(current.name) : null;
    // Pit ids contain "/". Three.js removes that character from object.name, so a
    // sanitized name is not a pit id. Group names such as future_buildings are intact.
    if (named && named.kind !== 'pit' && named.kind !== 'pipe') return named;
    if (named?.kind === 'pipe') return { kind: 'pipe', id: named.id, extras: plainExtras(current.userData) };
    current = current.parent;
  }
  return null;
}

function plainExtras(data: object): Record<string, unknown> {
  const extras: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === 'jobSaved' || key === 'gltfExtensions') continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') extras[key] = value;
  }
  return extras;
}

function labelModelPits(root: THREE.Object3D) {
  root.traverse((object) => {
    const data = object.userData as { kind?: string; id?: string };
    // Three.js strips "/" from node names, so the pit id lives in the glTF extras.
    if (data.kind !== 'pit' || typeof data.id !== 'string' || !data.id) return;
    const label = document.createElement('div');
    label.className = 'job-map-label';
    label.textContent = data.id;
    const tag = new CSS2DObject(label);
    tag.position.set(0, 1.2, 0);
    object.add(tag);
  });
}

function setNodeVisible(root: THREE.Object3D, kind: 'existing' | 'design', visible: boolean) {
  root.traverse((object) => {
    const named = classifyNode(object.name);
    if (named?.kind === kind) object.visible = visible;
  });
}

function setFinished(root: THREE.Object3D, visible: boolean, clear: boolean) {
  root.traverse((object) => {
    const named = classifyNode(object.name);
    if (named?.kind !== 'buildings' && named?.kind !== 'landscape') return;
    object.visible = visible;
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) tuneFinished(material, clear);
    });
  });
}

function tuneFinished(material: THREE.Material, clear: boolean) {
  const mat = material as THREE.MeshStandardMaterial;
  const saved = mat.userData.jobSaved as SavedMaterial | undefined;
  if (!saved) {
    mat.userData.jobSaved = { transparent: mat.transparent, opacity: mat.opacity, depthWrite: mat.depthWrite };
  }
  const base = mat.userData.jobSaved as SavedMaterial;
  if (clear) {
    mat.transparent = true;
    mat.opacity = Math.min(base.opacity, 0.38);
    mat.depthWrite = false;
  } else {
    mat.transparent = base.transparent;
    mat.opacity = base.opacity;
    mat.depthWrite = base.depthWrite;
  }
  mat.needsUpdate = true;
}

function placeJobModel(root: THREE.Object3D, frame: { originE: number; originN: number; datum: number }) {
  // Keep the authored root. teviot_local_frame already places the world on app local
  // metres: x = E, y = AHD, z = -N. Identity would drop it onto the old sheet origin.
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  if (size.z + 1 < size.y * 0.5 && size.y > 80) root.rotation.x = -Math.PI / 2;
  root.updateMatrixWorld(true);
  const placed = new THREE.Box3().setFromObject(root);
  if (placed.min.z > 1000) root.scale.z = -1;
  root.updateMatrixWorld(true);
  const sitting = new THREE.Box3().setFromObject(root);
  // Shift onto the same local origin as the generated scene, and sit the lowest
  // point on y = 0 so the 1x–5x slider exaggerates from the ground.
  root.position.set(-frame.originE, -sitting.min.y, frame.originN);
}

async function loadJobModel(url: string) {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  try {
    return await loader.loadAsync(url);
  } finally {
    draco.dispose();
  }
}
