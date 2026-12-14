import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CAMERA_PRESET_ORDER,
  DEFAULT_LAYERS,
  MARKER_FALLBACK_RL,
  formatArea,
  formatGrid,
  formatLevel,
  formatVolume,
  markerOnSite,
  mgaToThree,
  originFromManifest,
  padShortName,
  parseManifest,
  presetShortLabel,
  siteAssetUrls,
  type SiteLayers,
  type SiteManifest,
  type SiteMarker,
  type SiteOrigin,
  type SitePick,
} from '../lib/site3d.ts';
import { useRover } from '../rover-context.tsx';
import { useHeading } from '../heading-context.tsx';
import { MAP_ATTRIBUTION, MapHud } from './MapChrome.tsx';
import { PoseChrome } from './PoseChrome.tsx';
import { type SceneHandle, loadSiteModel, mountSiteScene } from './site3d-engine.ts';

const LAYER_PILLS: { key: keyof SiteLayers; label: string }[] = [
  { key: 'pads', label: 'Pads' },
  { key: 'pipes', label: 'Stormwater Pipes' },
  { key: 'pits', label: 'Pits' },
  { key: 'strings', label: 'Control Strings' },
  { key: 'boundary', label: 'Lot Boundary' },
  { key: 'xray', label: 'Terrain X-Ray' },
  { key: 'labels', label: 'Labels' },
];

export function NativeSiteMap({
  onMode,
  pin,
  photoPins = [],
  onPhoto,
  optionsOpen,
  onOptions,
  onSearch,
}: {
  onMode: (mode: '2d' | '3d' | 'ground') => void;
  pin: SiteMarker | null;
  photoPins?: { id: string; mgaE: number; mgaN: number; label: string }[];
  onPhoto?: (id: string) => void;
  optionsOpen: boolean;
  onOptions: () => void;
  onSearch: () => void;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const api = useRef<SceneHandle | null>(null);
  const { fix } = useRover();
  const pose = useHeading();
  const poseRef = useRef(pose);
  poseRef.current = pose;
  const [manifest, setManifest] = useState<SiteManifest | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState('Loading the 3D view');
  const [layers, setLayers] = useState<SiteLayers>(DEFAULT_LAYERS);
  const [preset, setPreset] = useState('Overview');
  const [viewsOpen, setViewsOpen] = useState(false);
  const [layerSlot, setLayerSlot] = useState<HTMLElement | null>(null);
  const [tour, setTour] = useState(false);
  const [selection, setSelection] = useState<SitePick | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    let dead = false;
    let handle: SceneHandle | null = null;
    const urls = siteAssetUrls(import.meta.env.BASE_URL);

    void (async () => {
      try {
        setPhase('Reading the site register');
        const response = await fetch(urls.manifest);
        if (!response.ok) throw new Error('The site register did not load.');
        const parsed = parseManifest(await response.json());
        if (dead) return;
        setManifest(parsed);
        setPhase('Downloading the site model');
        const gltf = await loadSiteModel(urls.model, (ratio) => {
          if (dead) return;
          setProgress(ratio);
          if (ratio >= 1) setPhase('Reading the site model');
        });
        if (dead) return;
        setPhase('Opening the site');
        handle = mountSiteScene(parent, gltf, parsed, {
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          dark: document.documentElement.dataset.theme === 'dark',
          onPick: (pick) => {
            setSelection(pick);
            setTour(false);
          },
          onPhoto,
          onTour: (playing) => setTour(playing),
          onNavigate: () => poseRef.current.setFollow(false),
        });
        api.current = handle;
        if (!dead) {
          setStatus('ready');
          setProgress(1);
        }
      } catch (cause) {
        if (dead) return;
        setStatus('error');
        setError(cause instanceof Error ? cause.message : 'The 3D site did not open.');
      }
    })();

    return () => {
      dead = true;
      handle?.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    api.current?.setLayers(layers);
  }, [layers, status]);

  useEffect(() => {
    api.current?.setTour(tour);
  }, [tour, status]);

  useEffect(() => {
    const apply = () => api.current?.setTheme(document.documentElement.dataset.theme === 'dark');
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [status]);

  const origin: SiteOrigin | null = manifest ? originFromManifest(manifest) : null;
  const beacon = useMemo(() => {
    if (!origin) return null;
    if (fix.mgaE != null && fix.mgaN != null) {
      const position = mgaToThree(fix.mgaE, fix.mgaN, fix.rl ?? MARKER_FALLBACK_RL, origin);
      return markerOnSite(position) ? { position, label: 'Rover', kind: 'rover' as const } : null;
    }
    if (!pin) return null;
    const position = mgaToThree(pin.mgaE, pin.mgaN, pin.rl ?? MARKER_FALLBACK_RL, origin);
    return markerOnSite(position) ? { position, label: pin.label, kind: 'pin' as const } : null;
  }, [origin, fix.mgaE, fix.mgaN, fix.rl, pin]);

  useEffect(() => {
    api.current?.setMarker(beacon ? { position: beacon.position, label: beacon.label } : null);
  }, [beacon, status]);

  const photoPinKey = photoPins.map((item) => `${item.id}:${item.mgaE.toFixed(2)}:${item.mgaN.toFixed(2)}:${item.label}`).join('|');
  useEffect(() => {
    if (!manifest || status !== 'ready') return;
    const siteOrigin = originFromManifest(manifest);
    api.current?.setPhotoPins(
      photoPins.flatMap((item) => {
        const position = mgaToThree(item.mgaE, item.mgaN, MARKER_FALLBACK_RL, siteOrigin);
        return markerOnSite(position) ? [{ id: item.id, position, label: item.label }] : [];
      }),
    );
    // photoPinKey tracks the pin list. photoPins is read from this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest, photoPinKey, status]);

  useLayoutEffect(() => {
    setLayerSlot(optionsOpen ? document.getElementById('map-options-slot') : null);
  }, [optionsOpen]);

  function choosePreset(key: string) {
    setPreset(key);
    setTour(false);
    setSelection(null);
    api.current?.clearPick();
    if (key === 'Stormwater Network') setLayers((current) => ({ ...current, xray: true }));
    api.current?.flyToPreset(key);
  }

  const percent = Math.round(progress * 100);
  const layerCount = LAYER_PILLS.filter((item) => layers[item.key]).length;
  const locateLabel = beacon?.kind === 'pin' ? 'Pin' : fix.kind === 'off' ? 'Locate' : 'Rover';

  useEffect(() => {
    if (!pose.follow || !manifest || fix.mgaE == null || fix.mgaN == null) return;
    const origin = originFromManifest(manifest);
    const position = mgaToThree(fix.mgaE, fix.mgaN, fix.rl ?? MARKER_FALLBACK_RL, origin);
    api.current?.holdPose(position, pose.headingUp ? pose.heading : null, fix.accuracy);
  }, [pose.follow, pose.headingUp, pose.heading, manifest, fix.mgaE, fix.mgaN, fix.rl, fix.accuracy]);

  function locate() {
    setTour(false);
    setViewsOpen(false);
    pose.setFollow(true);
    if (fix.mgaE != null && fix.mgaN != null && manifest) {
      const origin = originFromManifest(manifest);
      const position = mgaToThree(fix.mgaE, fix.mgaN, fix.rl ?? MARKER_FALLBACK_RL, origin);
      api.current?.holdPose(position, pose.headingUp ? pose.heading : null, fix.accuracy);
      return;
    }
    if (beacon) {
      api.current?.flyToPoint(beacon.position);
      return;
    }
    choosePreset('Overview');
  }

  return (
    <div className="map-frame">
      <div className="native-stage site-3d">
        <div ref={host} className="native-host" />
        <PoseChrome />
        <div className="native-ui">
          <MapHud
            mode="3d"
            onMode={onMode}
            onSearch={onSearch}
            layerCount={layerCount}
            optionsOpen={optionsOpen}
            onOptions={onOptions}
            onLocate={locate}
            locateLabel={locateLabel}
            onZoomIn={() => api.current?.nudgeZoom(1)}
            onZoomOut={() => api.current?.nudgeZoom(-1)}
            onReset={() => choosePreset('Overview')}
            views={{
              open: viewsOpen,
              onToggle: () => setViewsOpen((open) => !open),
              presets: CAMERA_PRESET_ORDER.map((key) => ({
                key,
                label: presetShortLabel(key),
                active: preset === key,
                onSelect: () => {
                  choosePreset(key);
                  setViewsOpen(false);
                },
              })),
              tourOn: tour,
              tourDisabled: status !== 'ready',
              onTour: () => setTour((playing) => !playing),
            }}
            attribution={MAP_ATTRIBUTION}
          />
          {layerSlot
            ? createPortal(
                <div className="sheet-layers" role="group" aria-label="3D layers">
                  {LAYER_PILLS.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className={layers[item.key] ? 'on' : ''}
                      aria-pressed={layers[item.key]}
                      onClick={() => setLayers((current) => ({ ...current, [item.key]: !current[item.key] }))}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>,
                layerSlot,
              )
            : null}
          {status === 'loading' ? (
            <div className="site3d-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={phase}>
              <p>{phase}</p>
              <div className="site3d-progress-track">
                <span style={{ width: `${Math.max(percent, 8)}%` }} />
              </div>
            </div>
          ) : null}
          {status === 'error' ? (
            <div className="site3d-progress">
              <p>{error}</p>
              <button type="button" className="btn small" onClick={() => onMode('2d')}>
                Back to the 2D map
              </button>
            </div>
          ) : null}
          {selection ? <PickCard pick={selection} onClose={() => { setSelection(null); api.current?.clearPick(); }} /> : null}
        </div>
      </div>
    </div>
  );
}

function PickCard({ pick, onClose }: { pick: SitePick; onClose: () => void }) {
  const title = pick.kind === 'pad' ? padShortName(pick.name) : pick.id;
  return (
    <aside className="site3d-card" aria-label={title}>
      <div className="row spread">
        <strong>{title}</strong>
        <button type="button" className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      {pick.kind === 'pad' ? (
        <dl className="stat-grid">
          <div>
            <dt>FFL</dt>
            <dd>{formatLevel(pick.ffl)}</dd>
          </div>
          <div>
            <dt>BEL</dt>
            <dd>{formatLevel(pick.bel)}</dd>
          </div>
          <div>
            <dt>Area</dt>
            <dd>{formatArea(pick.area)}</dd>
          </div>
          <div>
            <dt>Cut / fill</dt>
            <dd>
              {formatVolume(pick.cut)} cut
              <br />
              {formatVolume(pick.fill)} fill
            </dd>
          </div>
        </dl>
      ) : (
        <dl className="stat-grid">
          <div>
            <dt>Line</dt>
            <dd>{pick.line || 'Blank'}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{pick.type || 'Blank'}</dd>
          </div>
          <div>
            <dt>Size</dt>
            <dd>{pick.size || 'Blank'}</dd>
          </div>
          <div>
            <dt>MGA2020</dt>
            <dd>
              E {formatGrid(pick.mgaE)}
              <br />N {formatGrid(pick.mgaN)}
            </dd>
          </div>
        </dl>
      )}
      {pick.kind === 'pit' && pick.flagged ? <p className="callout warn">{pick.flag || 'Plan and setout disagree. Check this pit before you dig.'}</p> : null}
    </aside>
  );
}
