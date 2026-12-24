import { useEffect, useMemo, useRef, useState } from 'react';
import { CUTFILL_BASE, RENDER_BASE, renderBaseSvg } from '../lib/renderbase.ts';
import { ArcosSvg } from './ArcosMap.tsx';
import { frameImageSvg, labelsAtThisZoom, layoutLabels, pitScreenSize, siteRing } from '../lib/planframe.ts';
import { MAP_SHEETS, type BackdropId } from '../lib/mapprefs.ts';
import { pitIsFlagged } from '../lib/pits.ts';
import type { SiteDataset } from '../lib/import-store.ts';
import type { HeightPin } from '../lib/state.ts';
import { useRover } from '../rover-context.tsx';
import { useHeading } from '../heading-context.tsx';
import { orientPipes, registeredSheetIds } from '../lib/georef.ts';
import { accuracyRadius, followFrame, panShift, svgHeadingRotation, worldFromView } from '../lib/mappose.ts';
import { MAP_ATTRIBUTION, MapHud } from './MapChrome.tsx';
import { PoseChrome } from './PoseChrome.tsx';
import { hitMetres, nearestWorkTarget } from '../lib/workpick.ts';
import {
  pitKind,
  placedStructures,
  surveyBounds,
  type Bounds,
  type PitKind,
  type PipeRow,
  type StructureRow,
  type WorkBox,
} from '../lib/survey.ts';

export type MapPin = { id: string; e: number; n: number; photoId: string; tag?: string; offsite?: boolean };

type View = { minE: number; minN: number; w: number; h: number };

function viewFrom(bounds: Bounds): View {
  return { minE: bounds.minE, minN: bounds.minN, w: bounds.maxE - bounds.minE, h: bounds.maxN - bounds.minN };
}

/** Match the site box to the frame so the drawing fills a tall phone or a wide desktop. */
function fitView(bounds: Bounds, width: number, height: number): View {
  const base = viewFrom(bounds);
  if (width < 8 || height < 8 || base.w <= 0 || base.h <= 0) return base;
  const frame = width / height;
  const current = base.w / base.h;
  if (Math.abs(frame - current) < 0.01) return base;
  if (current > frame) {
    const w = base.h * frame;
    return { minE: base.minE + (base.w - w) / 2, minN: base.minN, w, h: base.h };
  }
  const h = base.w / frame;
  return { minE: base.minE, minN: base.minN + (base.h - h) / 2, w: base.w, h };
}

function sameView(a: View | null, b: View | null): boolean {
  if (!a || !b) return a === b;
  return Math.abs(a.minE - b.minE) < 0.05 && Math.abs(a.minN - b.minN) < 0.05 && Math.abs(a.w - b.w) < 0.05 && Math.abs(a.h - b.h) < 0.05;
}

export function SiteMap({
  structures,
  pipes,
  visible,
  areas,
  pins,
  activeIds,
  activeBox,
  sheets,
  opacity,
  renderBase = true,
  showPlan = false,
  arcos = {},
  onControl,
  mode,
  highlightLine = null,
  progressIds = [],
  finishedIds = [],
  onStructure,
  onPipe,
  onArea,
  onPin,
  onBox,
  onPoint,
  backdrop = 'topdown',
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
  visible: (lineId: string) => boolean;
  areas: { id: string; box: WorkBox; latest: boolean }[];
  pins: MapPin[];
  activeIds: string[];
  activeBox: WorkBox | null;
  sheets?: Record<string, boolean>;
  opacity?: number;
  renderBase?: boolean;
  showPlan?: boolean;
  arcos?: Record<string, boolean>;
  onControl?: (id: string) => void;
  mode: 'browse' | 'mark' | 'place';
  highlightLine?: string | null;
  progressIds?: string[];
  finishedIds?: string[];
  onStructure?: (id: string) => void;
  onPipe?: (id: string) => void;
  onArea?: (id: string) => void;
  onPin?: (photoId: string) => void;
  onBox?: (box: WorkBox) => void;
  onPoint?: (point: { e: number; n: number }) => void;
  backdrop?: BackdropId;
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
  /** The other side of a GPS plan fit: fitted positions, or the positions before an accepted fit. */
  ghosts?: { id: string; e: number; n: number }[];
}) {
  const bounds = useMemo(() => surveyBounds(structures), [structures]);
  const [view, setView] = useState<View | null>(bounds ? viewFrom(bounds) : null);
  const [tool, setTool] = useState<'move' | 'box'>('move');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fittedRef = useRef<View | null>(null);
  const { fix } = useRover();
  const pose = useHeading();
  const viewRef = useRef(view);
  const spinRef = useRef(0);
  const originRef = useRef<{ e: number; n: number } | null>(null);
  const rotation = svgHeadingRotation(pose.heading, pose.headingUp);
  const origin = fix.localE != null && fix.localN != null ? { e: fix.localE, n: fix.localN } : null;
  spinRef.current = origin ? rotation : 0;
  originRef.current = origin;
  viewRef.current = view;
  const drag = useRef<{
    pointer: number;
    x: number;
    y: number;
    view: View;
    moved: boolean;
    box: WorkBox | null;
    originE: number;
    originN: number;
  } | null>(null);
  const pinch = useRef<{ dist: number; view: View } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    if (!view && bounds) setView(viewFrom(bounds));
  }, [bounds, view]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !bounds) return;
    const apply = () => {
      const rect = svg.getBoundingClientRect();
      const next = fitView(bounds, rect.width, rect.height);
      setView((prev) => {
        if (!prev || sameView(prev, fittedRef.current) || sameView(prev, viewFrom(bounds))) {
          fittedRef.current = next;
          return sameView(prev, next) ? prev : next;
        }
        return prev;
      });
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [bounds]);

  useEffect(() => {
    if (!pose.follow || fix.localE == null || fix.localN == null) return;
    setView((prev) => followFrame(prev, fix.localE as number, fix.localN as number));
  }, [pose.follow, fix.localE, fix.localN]);

  if (!bounds || !view) {
    return <p className="card">No setout coordinates on this plan yet. Add easting and northing in the levels table.</p>;
  }

  const byId = new Map(structures.map((row) => [row.id, row]));
  const shownPipes = pipes.filter((pipe) => visible(pipe.line));
  const shownIds = new Set<string>();
  for (const pipe of shownPipes) {
    if (visible(pipe.line)) {
      shownIds.add(pipe.from);
      shownIds.add(pipe.to);
    }
  }
  for (const row of structures) if (visible(row.line)) shownIds.add(row.id);
  const pits = placedStructures(structures).filter((row) => shownIds.has(row.id));

  function toWorld(clientX: number, clientY: number, current: View) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { e: current.minE, n: current.minN };
    const u = (clientX - rect.left) / rect.width;
    const v = (clientY - rect.top) / rect.height;
    const visual = { e: current.minE + u * current.w, n: current.minN + (1 - v) * current.h };
    const spinOrigin = originRef.current;
    if (!spinOrigin || !spinRef.current) return visual;
    return worldFromView(visual.e, visual.n, spinOrigin.e, spinOrigin.n, spinRef.current);
  }

  function screenSlop(current: View) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 4;
    return (28 / rect.width) * current.w;
  }

  function hit(point: { e: number; n: number }, current: View) {
    const slop = screenSlop(current);
    if (showLevels) {
      let level: HeightPin | null = null;
      let levelDist = slop;
      for (const item of levels) {
        const dist = Math.hypot(item.localE - point.e, item.localN - point.n);
        if (dist < levelDist) {
          level = item;
          levelDist = dist;
        }
      }
      if (level) return { kind: 'level' as const, level };
    }
    let pin: MapPin | null = null;
    let pinDist = slop;
    for (const item of pins) {
      const dist = Math.hypot(item.e - point.e, item.n - point.n);
      if (dist < pinDist) {
        pin = item;
        pinDist = dist;
      }
    }
    if (pin) return { kind: 'pin' as const, pin };
    const width = svgRef.current?.getBoundingClientRect().width || 360;
    const metresPerPx = current.w / Math.max(width, 1);
    const fat = mode === 'mark';
    const picked = nearestWorkTarget(
      point,
      pits.map((row) => ({ id: row.id, e: row.e as number, n: row.n as number })),
      shownPipes.flatMap((pipe) => {
        const a = byId.get(pipe.from);
        const b = byId.get(pipe.to);
        if (a?.e == null || a.n == null || b?.e == null || b.n == null) return [];
        return [{ id: pipe.id, from: pipe.from, to: pipe.to, a: { e: a.e, n: a.n }, b: { e: b.e, n: b.n } }];
      }),
      hitMetres(fat ? 44 : 28, metresPerPx),
      hitMetres(fat ? 56 : 16, metresPerPx),
    );
    if (picked?.kind === 'pit') {
      const pit = pits.find((row) => row.id === picked.id);
      if (pit) return { kind: 'pit' as const, pit };
    }
    if (picked?.kind === 'pipe') {
      const pipe = shownPipes.find((row) => row.id === picked.id);
      if (pipe) return { kind: 'pipe' as const, pipe };
    }
    const area = [...areas].reverse().find((item) => inside(point, item.box));
    if (area) return { kind: 'area' as const, area };
    return null;
  }

  function onPointerDown(event: React.PointerEvent) {
    const current = viewRef.current;
    if (!current) return;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, view: current };
      drag.current = null;
      return;
    }
    const world = toWorld(event.clientX, event.clientY, current);
    drag.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      view: current,
      moved: false,
      box: tool === 'box' && mode === 'mark' ? { e: world.e, n: world.n, w: 0, h: 0 } : null,
      originE: world.e,
      originN: world.n,
    };
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pose.setFollow(false);
      const scale = pinch.current.dist / dist;
      const start = pinch.current.view;
      const w = clamp(start.w * scale, 20, 800);
      const h = clamp(start.h * scale, 20, 800);
      const cx = start.minE + start.w / 2;
      const cy = start.minN + start.h / 2;
      setView({ minE: cx - w / 2, minN: cy - h / 2, w, h });
      return;
    }
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (Math.hypot(dx, dy) > 8) {
      gesture.moved = true;
      pose.setFollow(false);
    }
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (gesture.box && mode === 'mark') {
      const world = toWorld(event.clientX, event.clientY, gesture.view);
      const e = Math.min(gesture.originE, world.e);
      const n = Math.min(gesture.originN, world.n);
      gesture.box = { e, n, w: Math.abs(world.e - gesture.originE), h: Math.abs(world.n - gesture.originN) };
      setView((prev) => (prev ? { ...prev } : prev));
      return;
    }
    const shift = panShift(dx, dy, rect.width, rect.height, gesture.view.w, gesture.view.h, spinRef.current);
    setView({ ...gesture.view, minE: gesture.view.minE + shift.e, minN: gesture.view.minN + shift.n });
  }

  function onPointerUp(event: React.PointerEvent) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const gesture = drag.current;
    drag.current = null;
    const current = viewRef.current;
    if (!gesture || !current || gesture.pointer !== event.pointerId) return;
    if (gesture.box && gesture.moved && gesture.box.w > 1 && gesture.box.h > 1) {
      onBox?.(normalBox(gesture.box));
      return;
    }
    if (gesture.moved) return;
    const point = toWorld(event.clientX, event.clientY, current);
    if (mode === 'place') {
      onPoint?.(point);
      return;
    }
    const target = hit(point, current);
    if (!target) {
      if (mode === 'mark') onPoint?.(point);
      return;
    }
    if (target.kind === 'level') onLevel?.(target.level.id);
    else if (target.kind === 'pin') onPin?.(target.pin.photoId);
    else if (target.kind === 'pit') onStructure?.(target.pit.id);
    else if (target.kind === 'pipe') onPipe?.(target.pipe.id);
    else onArea?.(target.area.id);
  }

  const draft = drag.current?.box && drag.current.box.w > 1 ? normalBox(drag.current.box) : null;
  const label = view.w / 42;
  const px = svgRef.current?.clientWidth || 360;
  const metresPerPx = view.w / Math.max(px, 1);
  const sizePx = pitScreenSize(metresPerPx);
  const pitSize = sizePx * metresPerPx;
  const showLabels = mode === 'mark' ? metresPerPx < 0.85 : labelsAtThisZoom(metresPerPx);
  const labelPlaces = showLabels
    ? layoutLabels(
        pits.map((pit) => ({ id: pit.id, x: (pit.e as number) / metresPerPx, y: -(pit.n as number) / metresPerPx, r: sizePx })),
        11,
      )
    : [];
  const pinPlaces = layoutLabels(
    pins.map((pin) => ({ id: pin.id, x: pin.e / metresPerPx, y: -pin.n / metresPerPx, r: Math.max(10, 14) })),
    12,
  );

  function zoomBy(factor: number) {
    setView((prev) => {
      if (!prev) return prev;
      const cx = prev.minE + prev.w / 2;
      const cy = prev.minN + prev.h / 2;
      const w = Math.max(20, prev.w * factor);
      const h = Math.max(20, prev.h * factor);
      return { minE: cx - w / 2, minN: cy - h / 2, w, h };
    });
  }
  function resetView() {
    if (!bounds) return;
    const rect = svgRef.current?.getBoundingClientRect();
    const next = fitView(bounds, rect?.width ?? 0, rect?.height ?? 0);
    fittedRef.current = next;
    setView(next);
  }
  function locate() {
    pose.setFollow(true);
    if (fix.localE == null || fix.localN == null) {
      resetView();
      return;
    }
    setView((prev) => followFrame(prev, fix.localE as number, fix.localN as number));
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
          onZoomIn={() => zoomBy(0.72)}
          onZoomOut={() => zoomBy(1.4)}
          onReset={resetView}
          attribution={MAP_ATTRIBUTION}
        />
      ) : null}
      <svg
        ref={svgRef}
        className="site-map"
        viewBox={`${view.minE} ${-(view.minN + view.h)} ${view.w} ${view.h}`}
        role="img"
        aria-label="Site map"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <rect x={view.minE} y={-(view.minN + view.h)} width={view.w} height={view.h} className="map-ground" />
        <g transform={origin && rotation ? `rotate(${rotation} ${origin.e} ${-origin.n})` : undefined}>
        {(backdrop === 'topdown' || backdrop === 'cutfill') && renderBase ? <RenderBase href={backdrop === 'cutfill' ? CUTFILL_BASE.href : RENDER_BASE.href} /> : null}
        {showPlan || visible('earthworks') ? <SheetUnderlay sheets={showPlan ? sheets : {}} opacity={opacity ?? 0.5} bands={visible('earthworks')} /> : null}
        {showImports ? <ImportLayer datasets={imports} /> : null}
        {visible('site') ? <SiteFrame /> : null}
        {visible('site') ? (
          <g className="map-site">
            <text x={view.minE + 4} y={-(view.minN + view.h / 2)} fontSize={label * 1.3} className="map-road">
              Teviot Rd
            </text>
            <text x={view.minE + view.w / 2} y={-(view.minN + 6)} fontSize={label * 1.3} textAnchor="middle" className="map-road">
              Anderson Dr
            </text>
          </g>
        ) : null}
        {visible('esc') ? (
          <text x={view.minE + view.w - 4} y={-(view.minN + view.h - 6)} fontSize={label} textAnchor="end" className="map-note">
            Flow spreader NE — setout not read
          </text>
        ) : null}
        {visible('diary')
          ? areas.map((area) => (
              <rect
                key={area.id}
                x={area.box.e}
                y={-(area.box.n + area.box.h)}
                width={area.box.w}
                height={area.box.h}
                className={area.latest ? 'work-latest' : 'work-old'}
              />
            ))
          : null}
        {visible('diary') && activeBox ? (
          <rect x={activeBox.e} y={-(activeBox.n + activeBox.h)} width={activeBox.w} height={activeBox.h} className="work-latest" />
        ) : null}
        {draft ? <rect x={draft.e} y={-(draft.n + draft.h)} width={draft.w} height={draft.h} className="work-draft" /> : null}
        {ghosts.length > 0
          ? shownPipes.map((pipe) => {
              const a = ghosts.find((mark) => mark.id === pipe.from);
              const b = ghosts.find((mark) => mark.id === pipe.to);
              if (!a || !b) return null;
              return <line key={`ghost-${pipe.id}`} x1={a.e} y1={-a.n} x2={b.e} y2={-b.n} className="pipe-ghost" />;
            })
          : null}
        {orientPipes(structures, shownPipes).placed.map((pipe) => {
          const a = { e: pipe.fromE, n: pipe.fromN };
          const b = { e: pipe.toE, n: pipe.toN };
          const on = activeIds.includes(pipe.id) || activeIds.includes(pipe.line);
          const done = finishedIds.includes(pipe.id);
          const progress = progressIds.includes(pipe.id);
          const marked = on || done || progress;
          const dim = (highlightLine != null && pipe.line !== highlightLine && !marked) || (mode === 'mark' && (progressIds.length > 0 || activeIds.length > 0) && !marked);
          const pipeClass = done ? 'pipe done' : progress || on ? 'pipe progress' : dim ? 'pipe dim' : 'pipe';
          return (
            <line
              key={pipe.id}
              x1={a.e}
              y1={-a.n}
              x2={b.e}
              y2={-b.n}
              className={pipeClass}
              vectorEffect={mode === 'mark' ? 'non-scaling-stroke' : undefined}
            />
          );
        })}
        {pits.map((row) => {
          const on = activeIds.includes(row.id) || activeIds.includes(row.line);
          const done = finishedIds.includes(row.id);
          const progress = progressIds.includes(row.id);
          const place = labelPlaces.find((item) => item.id === row.id);
          return (
            <PitGlyph
              key={row.id}
              x={row.e as number}
              y={-(row.n as number)}
              kind={pitKind(row)}
              size={pitSize}
              label={row.id}
              labelSize={Math.max(11, 13) * metresPerPx}
              on={on}
              mark={done ? 'done' : progress || on ? 'progress' : ''}
              flagged={pitIsFlagged(row.id)}
              corrected={Boolean(row.correction)}
              showLabel={Boolean(place?.shown) || on}
              labelDx={(place?.dx ?? sizePx) * metresPerPx}
              labelDy={(place?.dy ?? -sizePx * 0.3) * metresPerPx}
              leader={Boolean(place?.leader)}
            />
          );
        })}
        {ghosts.map((mark) => (
          <circle key={`ghost-${mark.id}`} className="pit-ghost" cx={mark.e} cy={-mark.n} r={Math.max(pitSize * 1.6, 1.2)} />
        ))}
        <ArcosSvg layers={arcos} onString={onControl} />
        {showLevels
          ? levels.map((pin) => (
              <g key={pin.id} className="level-pin">
                <path
                  d={`M ${pin.localE} ${-pin.localN - Math.max(2.2, view.w / 80)} l ${Math.max(1.6, view.w / 110)} ${Math.max(2.2, view.w / 80)} l ${-Math.max(1.6, view.w / 110)} ${Math.max(2.2, view.w / 80)} l ${-Math.max(1.6, view.w / 110)} ${-Math.max(2.2, view.w / 80)} z`}
                />
              </g>
            ))
          : null}
        {visible('diary') || visible('photos') ? pins.map((pin) => {
          const place = pinPlaces.find((item) => item.id === pin.id);
          const labelText = pin.offsite ? 'Off site' : pin.tag;
          return (
            <g key={pin.id} className={pin.offsite ? 'photo-pin offsite' : 'photo-pin'} data-photo-id={pin.photoId}>
              <circle cx={pin.e} cy={-pin.n} r={Math.max(2, view.w / 70)} />
              {labelText && place?.shown ? (
                <text x={pin.e + place.dx * metresPerPx} y={-pin.n + place.dy * metresPerPx} fontSize={Math.max(11, 12) * metresPerPx}>
                  {labelText}
                </text>
              ) : null}
            </g>
          );
        }) : null}
        {origin ? <RoverMark e={origin.e} n={origin.n} heading={pose.heading} accuracy={accuracyRadius(fix.accuracy)} metresPerPx={metresPerPx} /> : null}
        </g>
      </svg>
      <PoseChrome />
      {mode === 'browse' ? null : (
        <div className="row map-tools">
          <button type="button" className="btn small" onClick={resetView}>
            Whole site
          </button>
          <button type="button" className={`btn small ${tool === 'box' ? 'primary' : ''}`} onClick={() => setTool(tool === 'box' ? 'move' : 'box')}>
            {tool === 'box' ? 'Drawing a box' : 'Draw a box'}
          </button>
        </div>
      )}
    </div>
  );
}

export function LayerBar({
  lines,
  visible,
  onToggle,
  onAll,
}: {
  lines: { id: string; name: string }[];
  visible: (id: string) => boolean;
  onToggle: (id: string) => void;
  onAll: (on: boolean) => void;
}) {
  return (
    <div className="layer-bar" aria-label="Map layers">
      <button type="button" className="btn small" onClick={() => onAll(true)}>
        All on
      </button>
      <button type="button" className="btn small" onClick={() => onAll(false)}>
        All off
      </button>
      {lines.map((line) => (
        <button
          key={line.id}
          type="button"
          className={`btn small ${visible(line.id) ? 'primary' : ''}`}
          aria-pressed={visible(line.id)}
          onClick={() => onToggle(line.id)}
        >
          {line.name.replace('Line ', '')}
        </button>
      ))}
    </div>
  );
}

function RenderBase({ href }: { href: string }) {
  const placed = renderBaseSvg();
  return (
    <image
      href={href}
      x={placed.x}
      y={placed.y}
      width={placed.width}
      height={placed.height}
      preserveAspectRatio="none"
      transform={`rotate(${placed.angle} ${placed.x} ${placed.y})`}
      pointerEvents="none"
    />
  );
}

const RECTIFIED_BANDS = './maps/plans-rectified/earthworks-bands.webp';

function SheetUnderlay({
  sheets,
  opacity,
  bands,
}: {
  sheets?: Record<string, boolean>;
  opacity: number;
  bands?: boolean;
}) {
  const frame = frameImageSvg();
  return (
    <g>
      {MAP_SHEETS.filter((sheet) => sheets?.[sheet.id] && sheet.rectified && registeredSheetIds().includes(sheet.id)).map((sheet) => (
        <image
          key={sheet.id}
          href={sheet.rectified}
          x={frame.x}
          y={frame.y}
          width={frame.width}
          height={frame.height}
          opacity={opacity}
          preserveAspectRatio="none"
          pointerEvents="none"
        />
      ))}
      {bands ? (
        <image
          href={RECTIFIED_BANDS}
          x={frame.x}
          y={frame.y}
          width={frame.width}
          height={frame.height}
          opacity={0.82}
          preserveAspectRatio="none"
          pointerEvents="none"
        />
      ) : null}
    </g>
  );
}

function ImportLayer({ datasets }: { datasets: SiteDataset[] }) {
  return (
    <g className="import-layer" pointerEvents="none">
      {datasets
        .filter((dataset) => dataset.visible)
        .map((dataset) => (
          <g key={dataset.id}>
            {dataset.lines.slice(0, 600).map((line, index) => (
              <polyline key={`${dataset.id}-l-${index}`} className={`import-${line.kind}`} points={line.points.slice(0, 240).map((point) => `${point.e},${-point.n}`).join(' ')} />
            ))}
            {dataset.points.slice(0, 1200).map((point, index) => (
              <circle key={`${dataset.id}-p-${index}`} className="import-point" cx={point.e} cy={-point.n} r={1.1} />
            ))}
          </g>
        ))}
    </g>
  );
}

function SiteFrame() {
  const ring = siteRing();
  if (ring.length < 3) return null;
  const points = ring.map((point) => `${point.e},${-point.n}`).join(' ');
  return <polygon className="site-boundary" points={points} />;
}

export function PitGlyph({
  x,
  y,
  kind,
  size,
  label,
  labelSize,
  on,
  mark = '',
  flagged = false,
  corrected = false,
  showLabel = true,
  labelDx,
  labelDy = 0,
  leader = false,
}: {
  x: number;
  y: number;
  kind: PitKind;
  size: number;
  label: string;
  labelSize: number;
  on: boolean;
  mark?: '' | 'progress' | 'done';
  flagged?: boolean;
  corrected?: boolean;
  showLabel?: boolean;
  labelDx?: number;
  labelDy?: number;
  leader?: boolean;
}) {
  const textDx = labelDx ?? size * 0.7;
  const textDy = labelDy ?? -size * 0.35;
  const s = size;
  return (
    <g className={`pit pit-${kind}${on ? ' on' : ''}${mark ? ` ${mark}` : ''}${flagged ? ' flagged' : ''}${corrected ? ' corrected' : ''}`} transform={`translate(${x} ${y})`}>
      {flagged ? <circle r={size * 1.7} className="pit-flag" /> : null}
      {corrected ? <circle r={size * 1.85} className="pit-correction" /> : null}
      {kind === 'manhole' ? (
        <>
          <circle r={s * 0.55} />
          <circle r={s * 0.28} className="pit-inner" />
        </>
      ) : null}
      {kind === 'inlet' ? (
        <>
          <rect x={-s * 0.5} y={-s * 0.5} width={s} height={s} />
          <line x1={-s * 0.35} y1={-s * 0.15} x2={s * 0.35} y2={-s * 0.15} className="pit-bar" />
          <line x1={-s * 0.35} y1={s * 0.15} x2={s * 0.35} y2={s * 0.15} className="pit-bar" />
        </>
      ) : null}
      {kind === 'double' ? (
        <>
          <rect x={-s} y={-s * 0.45} width={s * 2} height={s * 0.9} />
          <line x1={-s * 0.7} y1={0} x2={s * 0.7} y2={0} className="pit-bar" />
        </>
      ) : null}
      {kind === 'grate' ? (
        <>
          <rect x={-s * 0.85} y={-s * 0.28} width={s * 1.7} height={s * 0.56} />
          <line x1={-s * 0.45} y1={-s * 0.28} x2={-s * 0.45} y2={s * 0.28} className="pit-bar" />
          <line x1={0} y1={-s * 0.28} x2={0} y2={s * 0.28} className="pit-bar" />
          <line x1={s * 0.45} y1={-s * 0.28} x2={s * 0.45} y2={s * 0.28} className="pit-bar" />
        </>
      ) : null}
      {kind === 'headwall' ? <polygon points={`${-s * 0.3},${s * 0.45} ${-s},${-s * 0.15} ${s},${-s * 0.15} ${s * 0.3},${s * 0.45}`} /> : null}
      {showLabel ? (
        <>
          {leader ? <line x1={0} y1={0} x2={textDx} y2={textDy} className="pit-leader" vectorEffect="non-scaling-stroke" /> : null}
          <text x={textDx} y={textDy} fontSize={labelSize}>
            {label}
          </text>
        </>
      ) : null}
    </g>
  );
}

function RoverMark({ e, n, heading, accuracy, metresPerPx }: { e: number; n: number; heading: number | null; accuracy: number | null; metresPerPx: number }) {
  const len = Math.max(4, 18 * metresPerPx);
  const rad = heading == null ? null : (heading * Math.PI) / 180;
  return (
    <g className="rover-mark" aria-hidden="true">
      {accuracy != null ? <circle className="accuracy-ring" cx={e} cy={-n} r={accuracy} /> : null}
      <circle className="rover-here" cx={e} cy={-n} r={Math.max(1.1, 7 * metresPerPx)} />
      {rad != null ? <line className="rover-head" x1={e} y1={-n} x2={e + Math.sin(rad) * len} y2={-n - Math.cos(rad) * len} /> : null}
    </g>
  );
}

function inside(point: { e: number; n: number }, box: WorkBox) {
  return point.e >= box.e && point.e <= box.e + box.w && point.n >= box.n && point.n <= box.n + box.h;
}

function normalBox(box: WorkBox): WorkBox {
  return { e: box.e, n: box.n, w: Math.abs(box.w), h: Math.abs(box.h) };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

