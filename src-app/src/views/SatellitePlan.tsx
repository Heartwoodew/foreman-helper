import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { latLngToLocal, localToLatLng, type Alignment } from '../lib/align.ts';
import { EARTHWORKS_SHEET } from '../lib/earthworks.ts';
import { arcosSvgMatrix, labelsAtThisZoom, layoutLabels, pitScreenSize, PLAN_IMAGE, sheetSvgMatrix, siteRing } from '../lib/planframe.ts';
import { ArcosSvg, ARCOS_LAYERS } from './ArcosMap.tsx';
import { PLAN_SHEETS } from '../lib/mapprefs.ts';
import { pitKind, placedStructures, tightBounds, type PipeRow, type StructureRow, type WorkBox } from '../lib/survey.ts';
import { PitGlyph, type MapPin } from './SiteMap.tsx';

/** Esri World Imagery. Google satellite tiles need an API key, so they are not used. */
export const IMAGERY_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const IMAGERY_NAME = 'Esri World Imagery';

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
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [frame, setFrame] = useState(0);
  const [imagery, setImagery] = useState<'loading' | 'ok' | 'offline'>('loading');
  const alignRef = useRef(alignment);
  alignRef.current = alignment;
  const live = useRef({ onStructure, onPipe, onPin, onArea, visible, aligning, geoPins });
  live.current = { onStructure, onPipe, onPin, onArea, visible, aligning, geoPins };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const tight = tightBounds(structures);
    if (!tight) return;
    const map = L.map(el, { zoomControl: false, attributionControl: true });
    const tiles = L.tileLayer(IMAGERY_URL, { attribution: 'Tiles © Esri', maxZoom: 20 });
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
      const hit = hitLocal(local, structures, pipes, pins, areas, live.current.visible);
      if (!hit) return;
      if (hit.kind === 'pit') live.current.onStructure?.(hit.id);
      else if (hit.kind === 'pipe') live.current.onPipe?.(hit.id);
      else if (hit.kind === 'pin') live.current.onPin?.(hit.photoId);
      else live.current.onArea?.(hit.id);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [structures, pipes, pins, areas]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (aligning) map.dragging.disable();
    else map.dragging.enable();
    const tight = tightBounds(structures);
    if (!tight) return;
    const sw = localToLatLng(tight.minE, tight.minN, alignment);
    const ne = localToLatLng(tight.maxE, tight.maxN, alignment);
    map.fitBounds(L.latLngBounds([sw.latitude, sw.longitude], [ne.latitude, ne.longitude]), { padding: [24, 24], animate: false });
    setFrame((value) => value + 1);
  }, [alignment, aligning, structures]);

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

  return (
    <div className="map-frame">
    <div className={`map-stage${aligning ? ' aligning' : ''}`}>
      <div ref={host} className="basemap" />
      <div className="north-arrow" aria-label="True north">
        <span>N</span>
        <i />
      </div>
      <svg className="plan-overlay" aria-label="Plan on the satellite image" onPointerDown={onPointerDown}>
        {frame >= 0 && map
          ? PLAN_SHEETS.filter((sheet) => sheets[sheet.id]).map((sheet) => (
              <image
                key={sheet.id}
                href={sheet.href}
                width={PLAN_IMAGE.width}
                height={PLAN_IMAGE.height}
                opacity={opacity}
                preserveAspectRatio="none"
                transform={sheetSvgMatrix(sheet.id, project)}
              />
            ))
          : null}
        {frame >= 0 && map && visible('earthworks') ? (
          <image
            href={EARTHWORKS_SHEET.bandsHref}
            width={PLAN_IMAGE.width}
            height={PLAN_IMAGE.height}
            opacity={0.82}
            preserveAspectRatio="none"
            transform={sheetSvgMatrix('earthworks-bands', project)}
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
                  showLabel={Boolean(place?.shown)}
                  labelDx={place?.dx ?? pitSize}
                  labelDy={place?.dy ?? -pitSize * 0.3}
                  leader={Boolean(place?.leader)}
                />
              );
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
        {frame >= 0 && map && visible('diary')
          ? pins.map((pin) => {
              const point = project(pin.e, pin.n);
              return <circle key={pin.id} className="photo-pin-dot" cx={point.x} cy={point.y} r={8} />;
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
      <div className="row map-tools">
        <button type="button" className="btn small" onClick={() => mapRef.current?.zoomIn()}>
          Closer
        </button>
        <button type="button" className="btn small" onClick={() => mapRef.current?.zoomOut()}>
          Wider
        </button>
        <span className="fine">{IMAGERY_NAME}. Sheets, pits, the boundary and Arcos layers share one frame.</span>
      </div>
    </div>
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
