import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { latLngToLocal, localToLatLng, type Alignment } from '../lib/align.ts';
import { arcosSvgMatrix, frameOverlay, labelsAtThisZoom, layoutLabels, pitScreenSize, siteRing } from '../lib/planframe.ts';
import { ArcosSvg, ARCOS_LAYERS } from './ArcosMap.tsx';
import { MAP_SHEETS } from '../lib/mapprefs.ts';
import { registeredSheetIds } from '../lib/georef.ts';
import { svgHeadingRotation } from '../lib/mappose.ts';
import { pitIsFlagged } from '../lib/pits.ts';
import type { SiteDataset } from '../lib/import-store.ts';
import type { HeightPin } from '../lib/state.ts';
import { pitKind, placedStructures, tightBounds, type PipeRow, type StructureRow, type WorkBox } from '../lib/survey.ts';
import { PitGlyph, type MapPin } from './SiteMap.tsx';
import { MapHud } from './MapChrome.tsx';
import type { BackdropId } from '../lib/mapprefs.ts';
import { useRover } from '../rover-context.tsx';
import { useHeading } from '../heading-context.tsx';
import { PoseChrome } from './PoseChrome.tsx';

/** Esri World Imagery. Google satellite tiles need an API key, so they are not used. */
export const IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const IMAGERY_NAME = 'Esri World Imagery';
export const IMAGERY_ATTRIBUTION = 'Tiles © Esri — Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community. Elevation: QLD Spatial / Logan LiDAR © State of Queensland (CC-BY 4.0).';

export function SatellitePlan({
  structures,
  pipes,
  visible,
  areas,
  pins,
  geoPins = [],
  focus = null,
  activeIds,
  sheets,
  opacity,
  alignment,
  aligning,
  arcos = {},
  highlightLine = null,
  onStructure,
  onPipe,
  onPin,
  onArea,
  onNudge,
  levels = [],
  imports = [],
  showLevels = true,
  showImports = true,
  onLevel,
  viewMode,
  onViewMode,
  optionsOpen = false,
  onOptions,
  onSearch,
  layerCount = 0,
  ghosts = [],
}: {
  structures: StructureRow[];
  pipes: PipeRow[];
  visible: (id: string) => boolean;
  areas: { id: string; box: WorkBox; latest: boolean }[];
  pins: MapPin[];
  geoPins?: { id: string; photoId: string; latitude: number; longitude: number }[];
  focus?: { latitude: number; longitude: number } | null;
  activeIds: string[];
  sheets: Record<string, boolean>;
  opacity: number;
  alignment: Alignment;
  aligning: boolean;
  arcos?: Record<string, boolean>;
  highlightLine?: string | null;
  onStructure?: (id: string) => void;
  onPipe?: (id: string) => void;
  onPin?: (photoId: string) => void;
  onArea?: (id: string) => void;
  onNudge?: (east: number, north: number) => void;
  levels?: HeightPin[];
  imports?: SiteDataset[];
  showLevels?: boolean;
  showImports?: boolean;
  onLevel?: (id: string) => void;
  onBackdrop?: (id: BackdropId) => void;
  onImport?: () => void;
  onVisuals?: () => void;
  viewMode?: '2d' | '3d' | 'ground';
  onViewMode?: (mode: '2d' | '3d' | 'ground') => void;
  optionsOpen?: boolean;
  onOptions?: () => void;
  onSearch?: () => void;
  layerCount?: number;
  ghosts?: { id: string; e: number; n: number }[];
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const { fix } = useRover();
  const pose = useHeading();
  const circleRef = useRef<L.Circle | null>(null);
  const spin = aligning ? 0 : svgHeadingRotation(pose.heading, pose.headingUp);
  const [frame, setFrame] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const [imagery, setImagery] = useState<'loading' | 'ok' | 'offline'>('loading');
  const alignRef = useRef(alignment);
  alignRef.current = alignment;
  const live = useRef({ onStructure, onPipe, onPin, onArea, onLevel, visible, aligning, geoPins, levels, showLevels, stopFollow: pose.setFollow });
  live.current = { onStructure, onPipe, onPin, onArea, onLevel, visible, aligning, geoPins, levels, showLevels, stopFollow: pose.setFollow };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const tight = tightBounds(structures);
    if (!tight) return;
    const map = L.map(el, { zoomControl: false, attributionControl: false });
    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
    const tiles = L.tileLayer(IMAGERY_URL, { attribution: IMAGERY_ATTRIBUTION, maxZoom: 20 });
    let failures = 0;
    tiles.on('tileerror', () => {
      failures += 1;
      if (failures > 4) setImagery('offline');
    });
    tiles.on('load', () => {
      if (failures < 5) setImagery('ok');
    });
    tiles.addTo(map);
    const sw = localToLatLng(tight.minE, tight.minN, alignRef.current);
    const ne = localToLatLng(tight.maxE, tight.maxN, alignRef.current);
    map.fitBounds(L.latLngBounds([sw.latitude, sw.longitude], [ne.latitude, ne.longitude]), { padding: [24, 24] });
    const bump = () => setFrame((value) => value + 1);
    map.on('move zoom', bump);
    map.on('dragstart', () => live.current.stopFollow(false));
    map.on('click', (event) => {
      if (live.current.aligning) return;
      if (live.current.visible('photos')) {
        const located = live.current.geoPins.find((pin) => {
          const point = map.latLngToContainerPoint([pin.latitude, pin.longitude]);
          return Math.hypot(point.x - event.containerPoint.x, point.y - event.containerPoint.y) < 18;
        });
        if (located) {
          live.current.onPin?.(located.photoId);
          return;
        }
      }
      const local = latLngToLocal(event.latlng.lat, event.latlng.lng, alignRef.current);
      if (live.current.showLevels) {
        const level = live.current.levels.find((pin) => Math.hypot(pin.localE - local.e, pin.localN - local.n) < 8);
        if (level) {
          live.current.onLevel?.(level.id);
          return;
        }
      }
      const hit = hitLocal(local, structures, pipes, pins, areas, live.current.visible);
      if (!hit) return;
      if (hit.kind === 'pit') live.current.onStructure?.(hit.id);
      else if (hit.kind === 'pipe') live.current.onPipe?.(hit.id);
      else if (hit.kind === 'pin') live.current.onPin?.(hit.photoId);
      else live.current.onArea?.(hit.id);
    });
    mapRef.current = map;
    setMapReady(true);
    let opened = false;
    const fitWindow = () => {
      map.invalidateSize({ animate: false });
      if (opened || el.clientWidth < 2 || el.clientHeight < 2) return;
      const box = tightBounds(structures);
      if (!box) return;
      opened = true;
      const fitSw = localToLatLng(box.minE, box.minN, alignRef.current);
      const fitNe = localToLatLng(box.maxE, box.maxN, alignRef.current);
      map.fitBounds(L.latLngBounds([fitSw.latitude, fitSw.longitude], [fitNe.latitude, fitNe.longitude]), { padding: [24, 24], animate: false });
    };
    const observer = new ResizeObserver(() => fitWindow());
    observer.observe(el);
    requestAnimationFrame(fitWindow);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [structures, pipes, pins, areas]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (aligning || spin) map.dragging.disable();
    else map.dragging.enable();
    if (pose.follow) return;
    const tight = tightBounds(structures);
    if (!tight) return;
    const sw = localToLatLng(tight.minE, tight.minN, alignment);
    const ne = localToLatLng(tight.maxE, tight.maxN, alignment);
    map.fitBounds(L.latLngBounds([sw.latitude, sw.longitude], [ne.latitude, ne.longitude]), { padding: [24, 24], animate: false });
    setFrame((value) => value + 1);
  }, [alignment, aligning, structures, spin, pose.follow]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    map.setView([focus.latitude, focus.longitude], Math.max(map.getZoom(), 18), { animate: false });
    setFrame((value) => value + 1);
  }, [focus]);

  const tight = tightBounds(structures);
  const map = mapRef.current;
  const project = (e: number, n: number) => {
    if (!map) return { x: 0, y: 0 };
    const ll = localToLatLng(e, n, alignment);
    const point = map.latLngToContainerPoint([ll.latitude, ll.longitude]);
    return { x: point.x, y: point.y };
  };
  const sample = project((tight?.minE ?? 0) + 10, tight?.minN ?? 0);
  const origin = project(tight?.minE ?? 0, tight?.minN ?? 0);
  const metresPerPx = sample.x === origin.x ? 1 : 10 / Math.abs(sample.x - origin.x);
  const pitSize = pitScreenSize(metresPerPx);
  const showLabels = labelsAtThisZoom(metresPerPx);
  const drawn = placedStructures(structures).filter((row) => visible(row.line));
  const labelPlaces = showLabels && map
    ? layoutLabels(
        drawn.map((row) => {
          const point = project(row.e as number, row.n as number);
          return { id: row.id, x: point.x, y: point.y, r: pitSize };
        }),
        11,
      )
    : [];

  function onPointerDown(event: React.PointerEvent) {
    if (!aligning || !onNudge) return;
    let lastX = event.clientX;
    let lastY = event.clientY;
    const move = (next: PointerEvent) => {
      const dx = next.clientX - lastX;
      const dy = next.clientY - lastY;
      lastX = next.clientX;
      lastY = next.clientY;
      onNudge(dx * metresPerPx, -dy * metresPerPx);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  useEffect(() => {
    const map = mapRef.current;
    if (!pose.follow || !map || fix.latitude == null || fix.longitude == null) return;
    const zoom = Math.max(map.getZoom() || 18, 18);
    map.setView([fix.latitude, fix.longitude], zoom, { animate: false });
  }, [pose.follow, fix.latitude, fix.longitude, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (fix.latitude == null || fix.longitude == null || fix.accuracy == null || fix.accuracy <= 0) {
      circleRef.current?.remove();
      circleRef.current = null;
      return;
    }
    if (!circleRef.current) {
      circleRef.current = L.circle([fix.latitude, fix.longitude], {
        radius: fix.accuracy,
        color: '#2563eb',
        weight: 1,
        fillColor: '#2563eb',
        fillOpacity: 0.15,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng([fix.latitude, fix.longitude]);
      circleRef.current.setRadius(fix.accuracy);
    }
  }, [fix.latitude, fix.longitude, fix.accuracy, mapReady]);

  function fitSite() {
    pose.setFollow(false);
    const map = mapRef.current;
    const box = tightBounds(structures);
    if (!map || !box) return;
    const sw = localToLatLng(box.minE, box.minN, alignRef.current);
    const ne = localToLatLng(box.maxE, box.maxN, alignRef.current);
    map.fitBounds(L.latLngBounds([sw.latitude, sw.longitude], [ne.latitude, ne.longitude]), { padding: [28, 28] });
  }
  function locate() {
    const map = mapRef.current;
    if (!map) return;
    pose.setFollow(true);
    if (fix.latitude != null && fix.longitude != null) {
      map.setView([fix.latitude, fix.longitude], Math.max(map.getZoom(), 18));
      return;
    }
    fitSite();
  }

  return (
    <div className="map-frame">
    {onOptions && onViewMode && viewMode ? (
      <MapHud
        mode={viewMode}
        onMode={onViewMode}
        onSearch={onSearch}
        layerCount={layerCount}
        optionsOpen={optionsOpen}
        onOptions={onOptions}
        onLocate={locate}
        locateLabel={fix.kind === 'off' ? 'Locate' : 'Rover'}
        onZoomIn={() => mapRef.current?.zoomIn()}
        onZoomOut={() => mapRef.current?.zoomOut()}
        onReset={fitSite}
      />
    ) : null}
    <div className={`map-stage${aligning ? ' aligning' : ''}${spin ? ' heading-up' : ''}`} style={spin ? { transform: `rotate(${-spin}deg)` } : undefined}>
      <div ref={host} className="basemap" />
      <div className="north-arrow" aria-label="True north">
        <span>N</span>
        <i />
      </div>
      <svg className="plan-overlay" aria-label="Plan on the satellite image" onPointerDown={onPointerDown}>
        {frame >= 0 && map
          ? MAP_SHEETS.filter((sheet) => sheets[sheet.id] && sheet.rectified && registeredSheetIds().includes(sheet.id)).map((sheet) => {
              const placed = frameOverlay(project);
              return (
                <image
                  key={sheet.id}
                  href={sheet.rectified}
                  x={placed.x}
                  y={placed.y}
                  width={placed.width}
                  height={placed.height}
                  opacity={opacity}
                  preserveAspectRatio="none"
                />
              );
            })
          : null}
        {frame >= 0 && map && visible('earthworks') ? (
          <image
            href="./maps/plans-rectified/earthworks-bands.webp"
            x={frameOverlay(project).x}
            y={frameOverlay(project).y}
            width={frameOverlay(project).width}
            height={frameOverlay(project).height}
            opacity={0.82}
            preserveAspectRatio="none"
          />
        ) : null}
        {frame >= 0 && map && visible('site') ? <SiteOutline project={project} /> : null}
        {frame >= 0 && map && tight && ARCOS_LAYERS.some((layer) => arcos[layer.id]) ? (
          <g transform={arcosSvgMatrix(project, (tight.minE + tight.maxE) / 2, (tight.minN + tight.maxN) / 2)}>
            <ArcosSvg layers={arcos} />
          </g>
        ) : null}
        {frame >= 0 && map
          ? pipes
              .filter((pipe) => visible(pipe.line))
              .map((pipe) => {
                const from = structures.find((row) => row.id === pipe.from);
                const to = structures.find((row) => row.id === pipe.to);
                if (from?.e == null || from.n == null || to?.e == null || to.n == null) return null;
                const a = project(from.e, from.n);
                const b = project(to.e, to.n);
                const hot = activeIds.includes(pipe.id);
                const dim = highlightLine != null && pipe.line !== highlightLine;
                return <line key={pipe.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={dim ? 'pipe dim' : hot ? 'pipe on' : 'pipe'} strokeWidth={hot && !dim ? 5 : 3} />;
              })
          : null}
        {frame >= 0 && map
          ? drawn.map((row) => {
              const point = project(row.e as number, row.n as number);
              const place = labelPlaces.find((item) => item.id === row.id);
              return (
                <PitGlyph
                  key={row.id}
                  x={point.x}
                  y={point.y}
                  kind={pitKind(row)}
                  size={pitSize}
                  label={row.id}
                  labelSize={11}
                  on={activeIds.includes(row.id)}
                  flagged={pitIsFlagged(row.id)}
                  corrected={Boolean(row.correction)}
                  showLabel={Boolean(place?.shown)}
                  labelDx={place?.dx ?? pitSize}
                  labelDy={place?.dy ?? -pitSize * 0.3}
                  leader={Boolean(place?.leader)}
                />
              );
            })
          : null}
        {frame >= 0 && map && ghosts.length > 0
          ? pipes
              .filter((pipe) => visible(pipe.line))
              .map((pipe) => {
                const from = ghosts.find((mark) => mark.id === pipe.from);
                const to = ghosts.find((mark) => mark.id === pipe.to);
                if (!from || !to) return null;
                const a = project(from.e, from.n);
                const b = project(to.e, to.n);
                return <line key={`ghost-${pipe.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="pipe-ghost" strokeWidth={2} />;
              })
          : null}
        {frame >= 0 && map
          ? ghosts.map((mark) => {
              const point = project(mark.e, mark.n);
              return <circle key={`ghost-${mark.id}`} className="pit-ghost" cx={point.x} cy={point.y} r={Math.max(pitSize * 1.4, 6)} />;
            })
          : null}
        {frame >= 0 && map && visible('diary')
          ? areas.map((area) => {
              const a = project(area.box.e, area.box.n + area.box.h);
              const b = project(area.box.e + area.box.w, area.box.n);
              return (
                <rect
                  key={area.id}
                  x={Math.min(a.x, b.x)}
                  y={Math.min(a.y, b.y)}
                  width={Math.abs(b.x - a.x)}
                  height={Math.abs(b.y - a.y)}
                  className={area.latest ? 'work-latest' : 'work-old'}
                />
              );
            })
          : null}
        {frame >= 0 && map && showImports
          ? imports
              .filter((dataset) => dataset.visible)
              .map((dataset) => (
                <g key={dataset.id} className="import-layer">
                  {dataset.lines.slice(0, 400).map((line, index) => (
                    <polyline
                      key={`${dataset.id}-${index}`}
                      className={`import-${line.kind}`}
                      points={line.points
                        .slice(0, 160)
                        .map((point) => {
                          const placed = project(point.e, point.n);
                          return `${placed.x},${placed.y}`;
                        })
                        .join(' ')}
                    />
                  ))}
                  {dataset.points.slice(0, 800).map((point, index) => {
                    const placed = project(point.e, point.n);
                    return <circle key={`${dataset.id}-p-${index}`} className="import-point" cx={placed.x} cy={placed.y} r={4} />;
                  })}
                </g>
              ))
          : null}
        {frame >= 0 && map && showLevels
          ? levels.map((pin) => {
              const point = project(pin.localE, pin.localN);
              return (
                <path
                  key={pin.id}
                  className="level-pin"
                  d={`M ${point.x} ${point.y - 14} l 8 14 l -8 14 l -8 -14 z`}
                />
              );
            })
          : null}
        {frame >= 0 && map && visible('diary')
          ? pins.map((pin) => {
              const point = project(pin.e, pin.n);
              return <circle key={pin.id} className={pin.offsite ? 'photo-pin-dot offsite' : 'photo-pin-dot'} data-photo-id={pin.photoId} cx={point.x} cy={point.y} r={8} />;
            })
          : null}
        {frame >= 0 && map && visible('photos')
          ? geoPins.map((pin) => {
              const point = map.latLngToContainerPoint([pin.latitude, pin.longitude]);
              const on = activeIds.includes(pin.id);
              return <circle key={pin.id} className={on ? 'geo-pin on' : 'geo-pin'} cx={point.x} cy={point.y} r={on ? 12 : 9} />;
            })
          : null}
      </svg>
      {imagery === 'offline' ? <p className="map-offline">No imagery. The plan still works on this phone.</p> : null}
    </div>
    <PoseChrome />
    </div>
  );
}

function SiteOutline({ project }: { project: (e: number, n: number) => { x: number; y: number } }) {
  const corners = siteRing().map((point) => project(point.e, point.n));
  return <polygon className="site-boundary" points={corners.map((point) => `${point.x},${point.y}`).join(' ')} />;
}

function hitLocal(
  local: { e: number; n: number },
  structures: StructureRow[],
  pipes: PipeRow[],
  pins: MapPin[],
  areas: { id: string; box: WorkBox }[],
  visible: (id: string) => boolean,
) {
  const pin = pins.find((item) => Math.hypot(item.e - local.e, item.n - local.n) < 6);
  if (pin && visible('diary')) return { kind: 'pin' as const, photoId: pin.photoId, id: pin.id };
  const pit = placedStructures(structures).find((row) => visible(row.line) && Math.hypot((row.e as number) - local.e, (row.n as number) - local.n) < 6);
  if (pit) return { kind: 'pit' as const, id: pit.id };
  for (const pipe of pipes) {
    if (!visible(pipe.line)) continue;
    const from = structures.find((row) => row.id === pipe.from);
    const to = structures.find((row) => row.id === pipe.to);
    if (from?.e == null || from.n == null || to?.e == null || to.n == null) continue;
    const dist = segmentDistance(local, { e: from.e, n: from.n }, { e: to.e, n: to.n });
    if (dist < 4) return { kind: 'pipe' as const, id: pipe.id };
  }
  const area = areas.find((item) => local.e >= item.box.e && local.e <= item.box.e + item.box.w && local.n >= item.box.n && local.n <= item.box.n + item.box.h);
  if (area && visible('diary')) return { kind: 'area' as const, id: area.id };
  return null;
}

function segmentDistance(point: { e: number; n: number }, a: { e: number; n: number }, b: { e: number; n: number }) {
  const dx = b.e - a.e;
  const dy = b.n - a.n;
  const len = dx * dx + dy * dy;
  if (len === 0) return Math.hypot(point.e - a.e, point.n - a.n);
  const t = Math.min(1, Math.max(0, ((point.e - a.e) * dx + (point.n - a.n) * dy) / len));
  return Math.hypot(point.e - (a.e + t * dx), point.n - (a.n + t * dy));
}
