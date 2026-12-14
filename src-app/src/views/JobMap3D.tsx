import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { alignmentFromOffset, localToLatLng, latLngToLocal, type Alignment } from '../lib/align.ts';
import { locatedStructures } from '../lib/corrections.ts';
import { chooseImageryZoom, imageryUrl, imageryUv, IMAGERY_ATTRIBUTION, type TileSpan } from '../lib/imagery.ts';
import {
  applyPhotoFit,
  buildGraphics,
  colourGraphics,
  DEFAULT_LAYERS,
  describePipe,
  describePit,
  jobModelUrl,
  mergeModelRecord,
  loadPhotoFit,
  NOT_RECORDED,
  TRUE_SCALE,
  type FeatureInfo,
  type MapContext,
  type MapLayers,
  type MapLog,
  type PhotoFit,
} from '../lib/map3d.ts';
import { resolvedAlignment, loadPrefs } from '../lib/mapprefs.ts';
import { wgsToLocal } from '../lib/mga.ts';
import { GREENBANK_PROJECT_ID } from '../lib/projects.ts';
import { LOG_IDS, type AppState } from '../lib/state.ts';
import { applySurvey, surveyBounds } from '../lib/survey.ts';
import { loadWorkProgress } from '../lib/workprogress.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { useArLaunch } from './ar-launch.tsx';
import { MapViewSwitch, type MapMode } from './MapChrome.tsx';
import { PhotoView } from './PhotoView.tsx';
import { mountJobMap, type JobMapHandle, type MapPick } from './map3d-engine.ts';
import './map3d.css';

const TILE_CACHE = 'field-helper-imagery';

export function JobMap3D({ onMode }: { onMode: (mode: MapMode) => void }) {
  const openAr = useArLaunch();
  const { state } = useAppState();
  const { project } = useCurrentProject();
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<JobMapHandle | null>(null);
  const [failed, setFailed] = useState(false);
  const [layers, setLayers] = useState<MapLayers>(DEFAULT_LAYERS);
  const [exaggeration, setExaggeration] = useState(TRUE_SCALE);
  const [info, setInfo] = useState<FeatureInfo | null>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [photoFit, setPhotoFit] = useState<PhotoFit | null>(null);
  const [modelNote, setModelNote] = useState('');
  const [imageryNote, setImageryNote] = useState('');
  const [gpsNote, setGpsNote] = useState('');
  const reducedMotion = usePrefersReducedMotion();

  const survey = useMemo(() => applySurvey(state.surveyEdits), [state.surveyEdits]);
  const logs = useMemo(() => projectLogs(state.logs, project.id), [state.logs, project.id]);
  const marks = useMemo(() => loadWorkProgress(project.id).items, [project.id]);
  const located = useMemo(() => locatedStructures(survey.structures, state.surveyEdits.structures), [survey.structures, state.surveyEdits.structures]);
  const structures = useMemo(() => applyPhotoFit(located, photoFit), [located, photoFit]);
  const graphics = useMemo(() => colourGraphics(buildGraphics(survey, structures), survey, structures, logs, marks), [survey, structures, logs, marks]);
  const ctx = useMemo<MapContext>(
    () => ({ book: survey, structures, logs, photoMeta: state.photoMeta, marks }),
    [survey, structures, logs, state.photoMeta, marks],
  );
  const ctxRef = useRef(ctx);
  useEffect(() => {
    ctxRef.current = ctx;
  }, [ctx]);

  const bounds = useMemo(() => surveyBounds(structures), [structures]);
  const alignment = useMemo(() => {
    if (!bounds) return null;
    const base = resolvedAlignment(loadPrefs(), project.id, bounds);
    if (!photoFit) return base;
    return alignmentFromOffset(base, {
      east: photoFit.east,
      north: photoFit.north,
      rotation: photoFit.rotation,
      scale: photoFit.scale,
    });
  }, [bounds, photoFit, project.id]);

  useEffect(() => {
    let cancel = false;
    void loadPhotoFit().then((fit) => {
      if (!cancel) setPhotoFit(fit);
    });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    const node = host.current;
    if (!node || project.id !== GREENBANK_PROJECT_ID) return;
    let map: JobMapHandle;
    try {
      map = mountJobMap(node, {
        reducedMotion,
        onPick: (pick) => openPick(pick, ctxRef.current, setInfo, setPhotoId),
      });
    } catch {
      setFailed(true);
      return;
    }
    handle.current = map;
    return () => {
      map.dispose();
      handle.current = null;
    };
  }, [project.id, reducedMotion]);

  useEffect(() => {
    handle.current?.setGraphics(graphics);
  }, [graphics, project.id, reducedMotion]);

  useEffect(() => {
    handle.current?.setLayers(layers);
  }, [layers, project.id, reducedMotion]);

  useEffect(() => {
    handle.current?.setExaggeration(exaggeration);
  }, [exaggeration, project.id, reducedMotion]);

  useEffect(() => {
    const url = jobModelUrl(survey, import.meta.env.BASE_URL);
    const map = handle.current;
    if (!map) return;
    if (!url) {
      map.clearModel();
      return;
    }
    let cancel = false;
    void map.loadModel(url).then((result) => {
      if (cancel) return;
      setModelNote(result === 'shown' ? '' : 'Site model could not be opened. Showing the generated pits and pipes.');
    });
    return () => {
      cancel = true;
    };
  }, [survey, project.id, reducedMotion]);

  useEffect(() => {
    const map = handle.current;
    if (!map || !alignment || !bounds) return;
    let cancel = false;
    const west = localToLatLng(bounds.minE, bounds.minN, alignment);
    const east = localToLatLng(bounds.maxE, bounds.maxN, alignment);
    const span = chooseImageryZoom(
      Math.min(west.longitude, east.longitude),
      Math.min(west.latitude, east.latitude),
      Math.max(west.longitude, east.longitude),
      Math.max(west.latitude, east.latitude),
    );
    void paintImagery(span).then((canvas) => {
      if (cancel || !canvas) {
        if (!cancel) setImageryNote('Aerial photo did not load. The ground is a flat colour.');
        return;
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      map.setImagery(texture, (e, n) => {
        const point = localToLatLng(e, n, alignment);
        return imageryUv(point.longitude, point.latitude, span);
      });
      setImageryNote('');
    });
    return () => {
      cancel = true;
    };
  }, [alignment, bounds, project.id, reducedMotion]);

  useEffect(() => {
    if (!alignment) return;
    handle.current?.setPhotos(photoPins(logs, state.photoMeta, alignment));
  }, [alignment, logs, state.photoMeta, graphics, project.id, reducedMotion]);

  function jumpToMe() {
    setGpsNote('');
    if (!navigator.geolocation) {
      setGpsNote('This phone has no location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const local = alignment
          ? latLngToLocal(position.coords.latitude, position.coords.longitude, alignment)
          : wgsToLocal(position.coords.latitude, position.coords.longitude);
        handle.current?.setGps(local);
        handle.current?.focusLocal(local.e, local.n);
      },
      () => setGpsNote('Location is off, or the phone denied it.'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 12_000 },
    );
  }

  if (project.id !== GREENBANK_PROJECT_ID) {
    return (
      <div className="map-frame job-map-frame">
        <div className="job-map">
          <div className="job-map-ui">
            <MapViewSwitch mode="ground" onMode={onMode} />
            <p className="job-map-note">This job has no pit and pipe book yet.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="map-frame job-map-frame">
      <div className="job-map">
        <div ref={host} className="job-map-host" />
        <div className="job-map-ui">
          <div className="job-map-top">
            <MapViewSwitch mode="ground" onMode={onMode} />
            <details className="job-map-layers">
              <summary>Layers</summary>
              <div className="job-map-panel">
                <Toggle label="Existing ground" checked={layers.existing} onChange={(existing) => setLayers({ ...layers, existing })} />
                <Toggle label="Design surface" checked={layers.design} onChange={(design) => setLayers({ ...layers, design })} />
                <Toggle label="Aerial photo" checked={layers.imagery} onChange={(imagery) => setLayers({ ...layers, imagery })} />
                <Toggle label="Photos" checked={layers.photos} onChange={(photos) => setLayers({ ...layers, photos })} />
                <Toggle label="Finished project" checked={layers.finished} onChange={(finished) => setLayers({ ...layers, finished })} />
                <Toggle
                  label="See through finished project"
                  checked={layers.finishedClear}
                  disabled={!layers.finished}
                  onChange={(finishedClear) => setLayers({ ...layers, finishedClear })}
                />
              </div>
            </details>
          </div>
          {graphics.flat ? <p className="job-map-note">No levels in the book yet. The ground is flat.</p> : null}
          {modelNote ? <p className="job-map-note">{modelNote}</p> : null}
          {imageryNote ? <p className="job-map-note">{imageryNote}</p> : null}
          {gpsNote ? <p className="job-map-note">{gpsNote}</p> : null}
          {failed ? <p className="job-map-note">This phone could not start the 3D view.</p> : null}
          <div className="job-map-tools">
            <div>
              {info ? <InfoSheet info={info} onClose={() => setInfo(null)} onPhoto={setPhotoId} /> : null}
              <label className="job-map-slider">
                Height {exaggeration.toFixed(1)}×
                <input
                  type="range"
                  min={TRUE_SCALE}
                  max={5}
                  step={0.1}
                  value={exaggeration}
                  aria-valuemin={TRUE_SCALE}
                  aria-valuemax={5}
                  aria-valuenow={exaggeration}
                  aria-label="Vertical exaggeration"
                  onChange={(event) => setExaggeration(Number(event.target.value))}
                />
              </label>
              <p className="job-map-attrib">{IMAGERY_ATTRIBUTION}</p>
            </div>
            <div className="job-map-side">
              {openAr ? (
                <button type="button" className="job-map-chip" onClick={openAr}>
                  AR view
                </button>
              ) : null}
              <button type="button" className="job-map-chip" onClick={jumpToMe}>
                My location
              </button>
              <button type="button" className="job-map-chip" onClick={() => handle.current?.reset()}>
                Reset view
              </button>
            </div>
          </div>
        </div>
        {photoId ? (
          <div className="job-map-photo" role="dialog" aria-label="Photo">
            <button type="button" className="job-map-chip" onClick={() => setPhotoId(null)}>
              Close
            </button>
            <PhotoView id={state.photoMeta[photoId]?.stampedId || photoId} large />
            <p>{photoCaption(info, photoId)}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

function InfoSheet({ info, onClose, onPhoto }: { info: FeatureInfo; onClose: () => void; onPhoto: (id: string) => void }) {
  return (
    <section className="job-map-sheet" aria-label={`${info.title} details`}>
      <header>
        <h2>{info.title}</h2>
        <button type="button" className="job-map-chip" onClick={onClose}>
          Close
        </button>
      </header>
      <dl className="job-map-rows">
        {info.rows.map((row) => (
          <span key={`${row.label}:${row.value}`} style={{ display: 'contents' }}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </span>
        ))}
      </dl>
      <h3>Photos</h3>
      {info.photos.length === 0 ? <p>{NOT_RECORDED}</p> : null}
      <div className="job-map-photos">
        {info.photos.map((photo) => (
          <button key={photo.id} type="button" onClick={() => onPhoto(photo.id)}>
            <PhotoView id={photo.id} />
            <span>{photo.date}</span>
            <span>{photo.note}</span>
          </button>
        ))}
      </div>
      <h3>Logs</h3>
      {info.logs.length === 0 ? <p>{NOT_RECORDED}</p> : null}
      {info.logs.map((entry) => (
        <a key={`${entry.logId}:${entry.id}`} className="job-map-log" href={`#/logs/${entry.logId}/${entry.id}`}>
          <strong>{entry.date}</strong> · {entry.title}
          <br />
          Status {entry.status}. {entry.notes}
        </a>
      ))}
    </section>
  );
}

function openPick(
  pick: MapPick | null,
  ctx: MapContext,
  setInfo: (info: FeatureInfo | null) => void,
  setPhotoId: (id: string | null) => void,
) {
  if (!pick) {
    setInfo(null);
    return;
  }
  if (pick.kind === 'photo') {
    setPhotoId(pick.id);
    return;
  }
  const info = pick.kind === 'pit' ? describePit(pick.id, ctx) : describePipe(pick.id, ctx);
  const base =
    info ?? {
      kind: pick.kind,
      id: pick.id,
      title: pick.id,
      rows: [
        { label: pick.kind === 'pit' ? 'Pit ID' : 'Line ID', value: pick.id },
        { label: 'Book record', value: NOT_RECORDED },
      ],
      photos: [],
      logs: [],
    };
  setInfo(mergeModelRecord(base, pick.extras));
}

function photoCaption(info: FeatureInfo | null, id: string): string {
  return info?.photos.find((photo) => photo.id === id)?.note ?? NOT_RECORDED;
}

function projectLogs(logs: AppState['logs'], projectId: string): MapLog[] {
  const rows: MapLog[] = [];
  for (const logId of LOG_IDS) {
    for (const record of logs[logId]) {
      if (record.projectId !== projectId) continue;
      rows.push({ logId, record });
    }
  }
  return rows;
}

function photoPins(logs: MapLog[], photoMeta: MapContext['photoMeta'], alignment: Alignment): { id: string; e: number; n: number }[] {
  const pins: { id: string; e: number; n: number }[] = [];
  const seen = new Set<string>();
  for (const entry of logs) {
    for (const pin of entry.record.pins ?? []) {
      if (pin.e == null || pin.n == null || seen.has(pin.photoId)) continue;
      seen.add(pin.photoId);
      pins.push({ id: pin.photoId, e: pin.e, n: pin.n });
    }
    for (const id of entry.record.photoIds ?? []) {
      if (seen.has(id)) continue;
      const meta = photoMeta[id];
      if (meta?.latitude == null || meta.longitude == null) continue;
      const local = latLngToLocal(meta.latitude, meta.longitude, alignment);
      seen.add(id);
      pins.push({ id, e: local.e, n: local.n });
    }
  }
  return pins;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

const TILE_SIZE = 256;

async function paintImagery(span: TileSpan): Promise<HTMLCanvasElement | null> {
  const cols = span.x1 - span.x0 + 1;
  const rows = span.y1 - span.y0 + 1;
  const canvas = document.createElement('canvas');
  canvas.width = cols * TILE_SIZE;
  canvas.height = rows * TILE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#8d947c';
  context.fillRect(0, 0, canvas.width, canvas.height);
  let painted = 0;
  for (let y = span.y0; y <= span.y1; y += 1) {
    for (let x = span.x0; x <= span.x1; x += 1) {
      try {
        const image = await loadTile(imageryUrl(span.zoom, x, y));
        context.drawImage(image.image, (x - span.x0) * TILE_SIZE, (y - span.y0) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        URL.revokeObjectURL(image.url);
        painted += 1;
      } catch {
        // A missing tile stays the flat ground colour.
      }
    }
  }
  return painted > 0 ? canvas : null;
}

async function loadTile(url: string): Promise<{ image: HTMLImageElement; url: string }> {
  const cache = 'caches' in window ? await caches.open(TILE_CACHE) : null;
  const cached = cache ? await cache.match(url) : undefined;
  let blob: Blob;
  if (cached) blob = await cached.blob();
  else {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) throw new Error('tile');
    if (cache) await cache.put(url, response.clone());
    blob = await response.blob();
  }
  const objectUrl = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = 'async';
  image.src = objectUrl;
  await image.decode();
  return { image, url: objectUrl };
}

