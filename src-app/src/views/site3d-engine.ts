import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { headingCameraOffset } from '../lib/mappose.ts';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import {
  easeInOutQuint,
  FLY_MS,
  isTap,
  padAtPoint,
  padShortName,
  presetForNode,
  presetUp,
  type CameraPreset,
  type PadRecord,
  type SiteLayers,
  type SiteManifest,
  type SitePick,
  type Vec3,
} from '../lib/site3d.ts';

export type SceneHooks = {
  reducedMotion: boolean;
  dark: boolean;
  onPick: (pick: SitePick) => void;
  onTour: (playing: boolean) => void;
  onPhoto?: (id: string) => void;
  onNavigate?: () => void;
};

export type SceneHandle = {
  flyToPreset: (key: string) => void;
  flyToPoint: (position: Vec3) => void;
  holdPose: (position: Vec3, heading: number | null, accuracy: number | null) => void;
  nudgeZoom: (direction: 1 | -1) => void;
  setLayers: (layers: SiteLayers) => void;
  setMarker: (marker: { position: Vec3; label: string } | null) => void;
  setPhotoPins: (pins: { id: string; position: Vec3; label: string }[]) => void;
  setTour: (playing: boolean) => void;
  setTheme: (dark: boolean) => void;
  clearPick: () => void;
  dispose: () => void;
};

type Fly = {
  fromP: THREE.Vector3;
  toP: THREE.Vector3;
  fromT: THREE.Vector3;
  toT: THREE.Vector3;
  fromU: THREE.Vector3;
  toU: THREE.Vector3;
  t0: number;
  dur: number;
  onDone?: () => void;
};

type SavedMaterial = { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] };

const PAD_NODES = ['Pad_Supermarket', 'Pad_T05_T15', 'Pad_FastFood', 'Pad_CarWash'];

export function loadSiteModel(url: string, onProgress: (ratio: number) => void): Promise<GLTF> {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      resolve,
      (event) => {
        if (event.total > 0) onProgress(Math.min(1, event.loaded / event.total));
      },
      reject,
    );
  });
}

export function mountSiteScene(host: HTMLElement, gltf: GLTF, manifest: SiteManifest, hooks: SceneHooks): SceneHandle {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.4, 5000);
  const width = host.clientWidth || 320;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: width < 700 ? 'low-power' : 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = hooks.dark ? 0.92 : 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 700 ? 1.5 : 2));
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.dataset.testid = 'site3d-canvas';
  renderer.domElement.setAttribute('aria-label', 'Teviot Road 3D site map');
  host.append(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.style.position = 'absolute';
  labels.domElement.style.inset = '0';
  labels.domElement.style.pointerEvents = 'none';
  host.append(labels.domElement);

  const sky = skyMaterial(hooks.dark);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 20), sky);
  skyDome.frustumCulled = false;
  skyDome.raycast = () => undefined;
  scene.add(skyDome);

  const hemi = new THREE.HemisphereLight(0xd7ecfb, 0xb7a48a, hooks.dark ? 0.38 : 0.62);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, hooks.dark ? 0.9 : 1.7);
  sun.position.set(180, 260, -120);
  sun.target.position.set(-4, 10, -30);
  sun.castShadow = true;
  const shadow = width < 800 ? 1024 : 2048;
  sun.shadow.mapSize.set(shadow, shadow);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 760;
  sun.shadow.camera.left = -240;
  sun.shadow.camera.right = 240;
  sun.shadow.camera.top = 240;
  sun.shadow.camera.bottom = -240;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  scene.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const casts = mesh.name.startsWith('Pad_') || mesh.name === 'Terrain_Ground' || mesh.name.startsWith('Pit_');
    mesh.castShadow = casts;
    mesh.receiveShadow = mesh.name === 'Terrain_Ground' || mesh.name.startsWith('Pad_');
    if (mesh.name.startsWith('Pad_') || mesh.name.startsWith('Pit_')) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) material.side = THREE.DoubleSide;
    }
  });

  const byName = (name: string) => scene.getObjectByName(name) ?? null;
  const padObjects = PAD_NODES.map(byName);
  const pipes = byName('Stormwater_Pipes');
  const pits = byName('Stormwater_Pits');
  const strings = byName('Control_Strings');
  const boundary = byName('Lot_Boundary');
  const terrain = byName('Terrain_Ground');
  const terrainMat = meshMaterial(terrain);
  const terrainOriginal = terrainMat
    ? { transparent: terrainMat.transparent, opacity: terrainMat.opacity, depthWrite: terrainMat.depthWrite }
    : null;

  const labelGroup = new THREE.Group();
  labelGroup.name = 'PadLabels';
  for (const pad of manifest.pads) {
    const anchor = pad.centre?.threejs_at_ffl;
    if (!anchor) continue;
    const element = document.createElement('div');
    element.className = 'pad-float';
    const text = document.createElement('span');
    text.textContent = `${padShortName(pad.name)} FFL ${pad.ffl_m.toFixed(2)}`;
    element.append(text);
    const tag = new CSS2DObject(element);
    tag.position.set(anchor[0], anchor[1] + 3.2, anchor[2]);
    tag.center.set(0.5, 0.5);
    labelGroup.add(tag);
  }
  scene.add(labelGroup);

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xff8a3d,
    emissive: 0xff6a00,
    emissiveIntensity: 1,
    roughness: 0.28,
  });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb067, transparent: true, opacity: 0.95 });
  const beacon = new THREE.Group();
  beacon.name = 'RoverBeacon';
  beacon.visible = false;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 7, 10),
    new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0xff6a00, emissiveIntensity: 0.5 }),
  );
  stem.position.y = 3.5;
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), glowMat);
  glow.position.y = 7.2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.12, 10, 48), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.35;
  const beaconText = document.createElement('span');
  const beaconEl = document.createElement('div');
  beaconEl.className = 'pad-float rover-float';
  beaconEl.append(beaconText);
  const beaconTag = new CSS2DObject(beaconEl);
  beaconTag.position.y = 9.2;
  beaconTag.center.set(0.5, 1);
  for (const part of [stem, glow, ring]) part.raycast = () => undefined;
  beacon.add(stem, glow, ring, beaconTag);
  scene.add(beacon);

  const photoPins = new THREE.Group();
  photoPins.name = 'PhotoPins';
  scene.add(photoPins);
  const photoPinGeo = new THREE.ConeGeometry(0.7, 2.2, 10);
  const photoPinMat = new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0xc2410c, emissiveIntensity: 0.45 });

  const lookTarget = new THREE.Vector3();
  let controls: OrbitControls | null = null;
  let fly: Fly | null = null;
  let flyToken = 0;
  let touring = false;
  let touringWanted = false;
  let layers: SiteLayers = {
    pads: true,
    pipes: true,
    pits: true,
    strings: true,
    boundary: true,
    xray: false,
    labels: true,
  };
  let saved: SavedMaterial[] = [];
  let running = true;
  let pageVisible = !document.hidden;
  let raf = 0;
  let sized = '';

  function configure(next: OrbitControls) {
    next.enableDamping = true;
    next.dampingFactor = 0.085;
    next.rotateSpeed = 0.65;
    next.zoomSpeed = 0.82;
    next.panSpeed = 0.75;
    next.enablePan = true;
    next.screenSpacePanning = true;
    next.minDistance = 8;
    next.maxDistance = 980;
    next.touches.ONE = THREE.TOUCH.ROTATE;
    next.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    const overhead = camera.up.y < 0.5;
    next.minPolarAngle = overhead ? 0.02 : 0.05;
    next.maxPolarAngle = overhead ? Math.PI * 0.98 : Math.PI / 2 - 0.11;
    next.addEventListener('start', () => interruptFromUser());
  }

  function rebuildControls() {
    const spinning = controls?.autoRotate ?? false;
    controls?.dispose();
    if (camera.up.lengthSq() < 1e-8) camera.up.set(0, 1, 0);
    camera.up.normalize();
    camera.lookAt(lookTarget);
    const next = new OrbitControls(camera, renderer.domElement);
    next.target.copy(lookTarget);
    configure(next);
    next.autoRotate = spinning;
    next.autoRotateSpeed = 0.55;
    next.enabled = true;
    next.update();
    controls = next;
  }

  function beginFly(position: Vec3, target: Vec3, up: Vec3, onDone?: () => void) {
    const token = ++flyToken;
    touring = false;
    if (controls) {
      controls.autoRotate = false;
      controls.enabled = false;
    }
    fly = {
      fromP: camera.position.clone(),
      toP: new THREE.Vector3(position.x, position.y, position.z),
      fromT: lookTarget.clone(),
      toT: new THREE.Vector3(target.x, target.y, target.z),
      fromU: camera.up.clone(),
      toU: new THREE.Vector3(up.x, up.y, up.z),
      t0: performance.now(),
      dur: hooks.reducedMotion ? 0 : FLY_MS,
      onDone: () => {
        if (token !== flyToken) return;
        onDone?.();
      },
    };
  }

  function stepFly(now: number) {
    if (!fly) return;
    const t = fly.dur <= 0 ? 1 : Math.min(1, (now - fly.t0) / fly.dur);
    const eased = easeInOutQuint(t);
    camera.position.lerpVectors(fly.fromP, fly.toP, eased);
    lookTarget.lerpVectors(fly.fromT, fly.toT, eased);
    camera.up.lerpVectors(fly.fromU, fly.toU, eased);
    if (camera.up.lengthSq() < 1e-6) camera.up.set(0, 1, 0);
    camera.up.normalize();
    camera.lookAt(lookTarget);
    if (t < 1) return;
    const done = fly.onDone;
    fly = null;
    rebuildControls();
    done?.();
  }

  function interruptFromUser() {
    const stopTour = touring || touringWanted;
    if (fly) {
      fly = null;
      flyToken += 1;
      rebuildControls();
    }
    touringWanted = false;
    touring = false;
    if (controls) controls.autoRotate = false;
    if (stopTour) hooks.onTour(false);
    hooks.onNavigate?.();
  }

  function flyToPreset(key: string) {
    const preset = manifest.camera_presets[key];
    if (!preset) return;
    touringWanted = false;
    touring = false;
    if (controls) controls.autoRotate = false;
    clearHighlight();
    beginFly(tuple(preset.position), tuple(preset.target), presetUp(key));
  }

  function frameObject(object: THREE.Object3D, preset: CameraPreset | null, presetKey: string | null) {
    if (preset && presetKey) {
      beginFly(tuple(preset.position), tuple(preset.target), presetUp(presetKey));
      return;
    }
    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const span = Math.max(12, box.getSize(new THREE.Vector3()).length());
    const position = center.clone().add(new THREE.Vector3(span * 0.7, span * 0.55, span * 0.9));
    beginFly(position, center, presetUp('Overview'));
  }

  function clearHighlight() {
    for (const item of saved) {
      const current = item.mesh.material;
      item.mesh.material = item.material;
      const clones = Array.isArray(current) ? current : [current];
      for (const material of clones) material.dispose();
    }
    saved = [];
  }

  function highlight(object: THREE.Object3D) {
    clearHighlight();
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      saved.push({ mesh, material: mesh.material });
      const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const clones = source.map((material) => {
        const clone = material.clone();
        if (clone instanceof THREE.MeshStandardMaterial) {
          clone.emissive.set(0xff8a3d);
          clone.emissiveIntensity = Math.max(clone.emissiveIntensity, 0.32);
        }
        return clone;
      });
      mesh.material = clones.length === 1 ? clones[0]! : clones;
    });
  }

  function selectPadRecord(pad: PadRecord) {
    const object = scene.getObjectByName(pad.node);
    const match = presetForNode(manifest, pad.node);
    if (object) {
      highlight(object);
      frameObject(object, match?.preset ?? null, match?.key ?? null);
    } else if (match) beginFly(tuple(match.preset.position), tuple(match.preset.target), presetUp(match.key));
    hooks.onPick({
      kind: 'pad',
      node: pad.node,
      name: pad.name,
      ffl: pad.ffl_m,
      bel: pad.bel_m,
      area: pad.area_m2,
      cut: pad.cut_fill_to_BEL_vs_2023_lidar.cut_m3,
      fill: pad.cut_fill_to_BEL_vs_2023_lidar.fill_m3,
    });
  }

  function selectPad(object: THREE.Object3D) {
    const pad = manifest.pads.find((item) => item.node === object.name);
    if (!pad) return;
    selectPadRecord(pad);
  }

  function selectPit(object: THREE.Object3D) {
    const extras = object.userData as {
      pit_id?: string;
      line?: string;
      type?: string;
      size?: string;
      mga2020_e?: number;
      mga2020_n?: number;
      flagged?: boolean;
      flag?: string;
    };
    highlight(object);
    frameObject(object, null, null);
    hooks.onPick({
      kind: 'pit',
      id: extras.pit_id || object.name.replace(/^Pit_/, '').replaceAll('_', '/'),
      line: extras.line || '',
      type: extras.type || '',
      size: extras.size || '',
      mgaE: typeof extras.mga2020_e === 'number' ? extras.mga2020_e : 0,
      mgaN: typeof extras.mga2020_n === 'number' ? extras.mga2020_n : 0,
      flagged: Boolean(extras.flagged),
      flag: extras.flag || '',
    });
  }

  function pitAlong(raycaster: THREE.Raycaster): THREE.Object3D | null {
    const group = scene.getObjectByName('Stormwater_Pits');
    if (!group) return null;
    let best: THREE.Object3D | null = null;
    let bestDist = 6;
    const box = new THREE.Box3();
    const center = new THREE.Vector3();
    for (const child of group.children) {
      if (!child.visible || !child.name.startsWith('Pit_')) continue;
      box.setFromObject(child);
      box.getCenter(center);
      const dist = raycaster.ray.distanceToPoint(center);
      if (dist < bestDist) {
        bestDist = dist;
        best = child;
      }
    }
    return best;
  }

  function pickAt(clientX: number, clientY: number) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(gltf.scene.children, true);
    const pinHit = ray.intersectObjects(photoPins.children, true).find((hit) => photoPinId(hit.object));
    const photoId = pinHit ? photoPinId(pinHit.object) : undefined;
    if (photoId) {
      hooks.onPhoto?.(photoId);
      return;
    }
    const pit = layers.pits ? pitAlong(ray) : null;
    if (pit) {
      selectPit(pit);
      return;
    }
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      const named = namedTarget(hit.object);
      if (named?.name.startsWith('Pad_')) {
        selectPad(named);
        return;
      }
      if (layers.pads) {
        const pad = padAtPoint(manifest, hit.point.x, hit.point.z);
        if (pad) {
          selectPadRecord(pad);
          return;
        }
      }
      if ((hit.object.name === 'Terrain_Ground' || named?.name === 'Terrain_Ground') && !layers.xray) return;
    }
  }

  let pointers = 0;
  let gesture: { x: number; y: number; t: number; moved: boolean } | null = null;
  function onDown(event: PointerEvent) {
    pointers += 1;
    if (!gesture) gesture = { x: event.clientX, y: event.clientY, t: performance.now(), moved: pointers > 1 };
    else gesture.moved = true;
    interruptFromUser();
  }
  function onMove(event: PointerEvent) {
    if (!gesture || gesture.moved) return;
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 6) gesture.moved = true;
  }
  function onUp(event: PointerEvent) {
    pointers = Math.max(0, pointers - 1);
    const current = gesture;
    if (pointers === 0) gesture = null;
    if (!current || current.moved || pointers > 0) return;
    if (!isTap(event.clientX - current.x, event.clientY - current.y, performance.now() - current.t)) return;
    pickAt(event.clientX, event.clientY);
  }
  function onCancel() {
    pointers = Math.max(0, pointers - 1);
    if (gesture) gesture.moved = true;
    if (pointers === 0) gesture = null;
  }
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointercancel', onCancel);

  function applyLayers(next: SiteLayers) {
    layers = next;
    for (const pad of padObjects) if (pad) pad.visible = next.pads;
    if (pipes) pipes.visible = next.pipes;
    if (pits) pits.visible = next.pits;
    if (strings) strings.visible = next.strings;
    if (boundary) boundary.visible = next.boundary;
    labelGroup.visible = next.labels;
    if (terrain) terrain.renderOrder = next.xray ? 1 : 0;
    if (pipes) pipes.renderOrder = next.xray ? 2 : 0;
    if (pits) pits.renderOrder = next.xray ? 2 : 0;
    if (terrainMat && terrainOriginal) {
      terrainMat.transparent = next.xray ? true : terrainOriginal.transparent;
      terrainMat.opacity = next.xray ? 0.35 : terrainOriginal.opacity;
      terrainMat.depthWrite = next.xray ? false : terrainOriginal.depthWrite;
      terrainMat.needsUpdate = true;
    }
  }

  function paintTheme(dark: boolean) {
    const look = dark
      ? { top: '#16304f', horizon: '#31445c', bottom: '#121820', hemiSky: 0x8ea4c4, hemiGround: 0x3a332c, hemi: 0.38, sun: 0.95, exposure: 0.92 }
      : { top: '#79c4f5', horizon: '#fff6e8', bottom: '#d9c7a6', hemiSky: 0xd7ecfb, hemiGround: 0xb7a48a, hemi: 0.62, sun: 1.7, exposure: 1.08 };
    sky.uniforms.topColor.value.set(look.top);
    sky.uniforms.horizonColor.value.set(look.horizon);
    sky.uniforms.bottomColor.value.set(look.bottom);
    hemi.color.set(look.hemiSky);
    hemi.groundColor.set(look.hemiGround);
    hemi.intensity = look.hemi;
    sun.intensity = look.sun;
    renderer.toneMappingExposure = look.exposure;
  }

  function resize() {
    const nextW = host.clientWidth || 1;
    const nextH = host.clientHeight || 1;
    const key = `${nextW}x${nextH}`;
    if (key === sized) return;
    sized = key;
    camera.aspect = nextW / nextH;
    camera.updateProjectionMatrix();
    renderer.setSize(nextW, nextH, false);
    labels.setSize(nextW, nextH);
  }

  function tick(now: number) {
    raf = 0;
    if (!running || !pageVisible) return;
    resize();
    if (fly) stepFly(now);
    if (camera.position.y < 2) camera.position.y = 2;
    if (controls?.enabled) controls.update();
    if (beacon.visible && !hooks.reducedMotion) {
      const pulse = 1 + Math.sin(now * 0.005) * 0.16;
      ring.scale.set(pulse, pulse, 1);
      glowMat.emissiveIntensity = 0.7 + Math.sin(now * 0.005) * 0.35;
    }
    renderer.render(scene, camera);
    labels.render(scene, camera);
    if (running && pageVisible) raf = requestAnimationFrame(tick);
  }

  function onVis() {
    pageVisible = !document.hidden;
    if (pageVisible && running && raf === 0) raf = requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', onVis);
  const observer = new ResizeObserver(() => {
    sized = '';
  });
  observer.observe(host);

  const overview = manifest.camera_presets.Overview;
  if (overview) {
    lookTarget.set(overview.target[0], overview.target[1], overview.target[2]);
    camera.up.set(0, 1, 0);
    if (hooks.reducedMotion) {
      camera.position.set(overview.position[0], overview.position[1], overview.position[2]);
    } else {
      camera.position.set(overview.position[0] + 28, overview.position[1] + 18, overview.position[2] + 36);
    }
    camera.lookAt(lookTarget);
    rebuildControls();
    if (!hooks.reducedMotion) beginFly(tuple(overview.position), tuple(overview.target), presetUp('Overview'));
  }
  paintTheme(hooks.dark);
  raf = requestAnimationFrame(tick);

  return {
    flyToPreset,
    nudgeZoom(direction) {
      touringWanted = false;
      touring = false;
      if (controls) controls.autoRotate = false;
      const offset = camera.position.clone().sub(lookTarget);
      const dist = Math.max(offset.length(), 0.1);
      const next = THREE.MathUtils.clamp(dist * (direction > 0 ? 0.78 : 1.28), 6, 900);
      offset.setLength(next);
      beginFly(
        { x: lookTarget.x + offset.x, y: lookTarget.y + offset.y, z: lookTarget.z + offset.z },
        { x: lookTarget.x, y: lookTarget.y, z: lookTarget.z },
        { x: camera.up.x, y: camera.up.y, z: camera.up.z },
      );
    },
    holdPose(position, heading, accuracy) {
      touringWanted = false;
      touring = false;
      fly = null;
      if (controls) controls.autoRotate = false;
      const target = new THREE.Vector3(position.x, position.y + 1.4, position.z);
      lookTarget.copy(target);
      const off = headingCameraOffset(heading, 28, 16);
      camera.position.set(position.x + off.x, position.y + off.y, position.z + off.z);
      camera.up.set(0, 1, 0);
      camera.lookAt(lookTarget);
      if (controls) {
        controls.target.copy(lookTarget);
        controls.update();
      }
      const radius = accuracy != null && accuracy > 0 ? accuracy : 0.4;
      let ring = scene.getObjectByName('accuracy-ring') as THREE.Mesh | undefined;
      if (!ring) {
        ring = new THREE.Mesh(
          new THREE.RingGeometry(0.92, 1, 48),
          new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
        );
        ring.name = 'accuracy-ring';
        ring.rotation.x = Math.PI / 2;
        ring.raycast = () => undefined;
        scene.add(ring);
      }
      ring.scale.set(radius, radius, radius);
      ring.position.set(position.x, position.y + 0.25, position.z);
      ring.visible = true;
    },
    flyToPoint(position) {
      touringWanted = false;
      touring = false;
      if (controls) controls.autoRotate = false;
      const target = { x: position.x, y: position.y + 1.4, z: position.z };
      beginFly({ x: position.x + 18, y: position.y + 16, z: position.z + 22 }, target, presetUp('Overview'));
    },
    setLayers: applyLayers,
    setPhotoPins(pins) {
      while (photoPins.children.length > 0) {
        const child = photoPins.children[0];
        if (child) photoPins.remove(child);
      }
      for (const pin of pins) {
        const mesh = new THREE.Mesh(photoPinGeo, photoPinMat);
        mesh.position.set(pin.position.x, pin.position.y + 1.2, pin.position.z);
        mesh.userData.photoId = pin.id;
        mesh.name = 'photo-pin';
        const text = document.createElement('span');
        text.textContent = pin.label;
        const el = document.createElement('div');
        el.className = 'photo-pin-tag';
        el.append(text);
        const tag = new CSS2DObject(el);
        tag.position.y = 2.4;
        mesh.add(tag);
        photoPins.add(mesh);
      }
    },
    setMarker(marker) {
      if (!marker) {
        beacon.visible = false;
        return;
      }
      beacon.visible = true;
      beacon.position.set(marker.position.x, marker.position.y, marker.position.z);
      beaconText.textContent = marker.label;
    },
    setTour(playing) {
      if (!playing) {
        touringWanted = false;
        touring = false;
        if (controls) controls.autoRotate = false;
        return;
      }
      if (touring || touringWanted) return;
      touringWanted = true;
      const home = manifest.camera_presets.Overview;
      if (!home) return;
      beginFly(tuple(home.position), tuple(home.target), presetUp('Overview'), () => {
        if (!touringWanted || !controls) return;
        touring = true;
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.55;
      });
    },
    setTheme: paintTheme,
    clearPick: clearHighlight,
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onCancel);
      clearHighlight();
      controls?.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        geometries.add(mesh.geometry);
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of list) {
          materials.add(material);
          const mapped = material as THREE.MeshStandardMaterial;
          if (mapped.map) textures.add(mapped.map);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      textures.forEach((texture) => texture.dispose());
      materials.forEach((material) => material.dispose());
      labels.domElement.remove();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

function tuple(value: [number, number, number]): Vec3 {
  return { x: value[0], y: value[1], z: value[2] };
}

function photoPinId(object: THREE.Object3D): string | undefined {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (typeof current.userData.photoId === 'string' && current.userData.photoId) return current.userData.photoId;
    current = current.parent;
  }
  return undefined;
}

function namedTarget(object: THREE.Object3D): THREE.Object3D | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.name.startsWith('Pad_') || current.name.startsWith('Pit_') || current.name === 'Terrain_Ground') return current;
    current = current.parent;
  }
  return null;
}

function meshMaterial(object: THREE.Object3D | null): THREE.MeshStandardMaterial | null {
  const mesh = object as THREE.Mesh | null;
  if (!mesh?.isMesh) return null;
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return material instanceof THREE.MeshStandardMaterial ? material : null;
}

function skyMaterial(dark: boolean) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(dark ? '#16304f' : '#79c4f5') },
      horizonColor: { value: new THREE.Color(dark ? '#31445c' : '#fff6e8') },
      bottomColor: { value: new THREE.Color(dark ? '#121820' : '#d9c7a6') },
    },
    vertexShader: `
      varying float vLift;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vLift = normalize(view.xyz).y;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      varying float vLift;
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      void main() {
        float h = clamp(vLift * 0.85 + 0.55, 0.0, 1.0);
        vec3 color = mix(bottomColor, horizonColor, smoothstep(0.0, 0.42, h));
        color = mix(color, topColor, smoothstep(0.28, 0.92, h));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}
