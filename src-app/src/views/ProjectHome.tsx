import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { preferredTargets } from '../lib/aralign.ts';
import { openEnvironmentCamera, requestCompassPermission } from '../lib/arsensors.ts';
import { readArDemo } from '../lib/arview.ts';
import type { LogRecord, PlanTransform } from '../lib/state.ts';
import {
  applySurvey,
  formatMetres,
  lineProgress,
  logsForLine,
  logsForStructure,
  pipeLength,
  progressPercent,
  statusLabel,
  type PipeRow,
  type StructureRow,
} from '../lib/survey.ts';
import { nudgeOffset, offsetIsMoved, offsetSummary, rotateOffset, scaleOffset, ZERO_OFFSET, type OverlayOffset } from '../lib/align.ts';
import { EARTHWORKS_BANDS, EARTHWORKS_NOTES, EARTHWORKS_QUANTITIES, EARTHWORKS_SHEET } from '../lib/earthworks.ts';
import { DRAWINGS, OVERLAY_GROUPS, PLAN_SHEETS, loadPrefs, projectOffset, resolvedAlignment, savePrefs, withProjectOffset, type BackdropId, type MapPrefs } from '../lib/mapprefs.ts';
import { MapOptionsSheet } from './MapChrome.tsx';
import { collectGallery } from '../lib/gallery.ts';
import { pinsForPhotos } from '../lib/georef.ts';
import { lotFitLabel } from '../lib/cadastre.ts';
import { CORRECTION_NOTE, locatedStructures } from '../lib/corrections.ts';
import { movedGhosts, proposePlanFits, structuresOnGround } from '../lib/geofit.ts';
import { wgsToLocal } from '../lib/mga.ts';
import { flaggedPits, pitIsFlagged } from '../lib/pits.ts';
import { loadLocalImports, type SiteDataset } from '../lib/import-store.ts';
import type { HeightPin } from '../lib/state.ts';
import { SiteVisuals } from './SiteVisuals.tsx';
import { TrimbleImport } from './TrimbleImport.tsx';
import { toMga } from '../lib/mga.ts';
import { GREENBANK_PROJECT_ID, projectLabel } from '../lib/projects.ts';
import type { SiteMarker } from '../lib/site3d.ts';
import { surveyBounds } from '../lib/survey.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { ProjectGallery } from './Gallery.tsx';
import { PhotoNoteEditor } from './PhotoNote.tsx';
import { PhotoView } from './PhotoView.tsx';
import { SiteMap } from './SiteMap.tsx';
import { LinePage } from './LinePage.tsx';
import { SatellitePlan } from './SatellitePlan.tsx';
import { ArcosNotes, ArcosReadout, ARCOS_LAYERS } from './ArcosMap.tsx';
import { AlignPad } from './AlignPad.tsx';
import { PlanFitBar } from './PlanFitBar.tsx';
import { SurveyEditor } from './SurveyTable.tsx';
import { ArLaunchProvider } from './ar-launch.tsx';
import './ar-camera.css';

const SiteView3D = lazy(() => import('./SiteView3D.tsx').then((mod) => ({ default: mod.SiteView3D })));
const ArCamera = lazy(() => import('./ArCamera.tsx').then((mod) => ({ default: mod.ArCamera })));
const NativeSiteMap = lazy(() => import('./NativeSiteMap.tsx').then((mod) => ({ default: mod.NativeSiteMap })));
const JobMap3D = lazy(() => import('./JobMap3D.tsx').then((mod) => ({ default: mod.JobMap3D })));

export function ProjectHome({
  panel,
  photoId,
  lineId,
  scene,
}: {
  panel: 'map' | 'levels' | 'photos' | 'line';
  photoId: string | null;
  lineId: string | null;
  scene?: '3d' | 'ground';
}) {
  const { state } = useAppState();
  const { project, select } = useCurrentProject();
  if (panel === 'photos') return <ProjectGallery logs={state.logs} photoMeta={state.photoMeta} projectId={project.id} />;
  if (panel === 'levels') return <LevelsLink />;
  if (panel === 'line' && lineId) return <LinePage lineId={lineId} />;
  return <Folder projectId={project.id} select={select} stateLogs={state.logs.diary} edits={state.surveyEdits} photoId={photoId} scene={scene} />;
}

function ThreeFallback({ onFlat }: { onFlat: () => void }) {
  return (
    <div className="map-frame">
      <div className="site-3d site3d-fallback">
        <p>Loading the 3D view…</p>
        <button type="button" className="btn small" onClick={onFlat}>
          2D map
        </button>
      </div>
    </div>
  );
}

function Folder({
  projectId,
  select,
  stateLogs,
  edits,
  photoId,
  scene,
}: {
  projectId: string;
  select: (id: string) => void;
  stateLogs: LogRecord[];
  edits: ReturnType<typeof useAppState>['state']['surveyEdits'];
  photoId: string | null;
  scene?: '3d' | 'ground';
}) {
  const { state, update } = useAppState();
  const project = state.projects.find((item) => item.id === projectId) ?? state.projects[0];
  const survey = useMemo(() => applySurvey(edits), [edits]);
  const framed = useMemo(() => locatedStructures(survey.structures, edits.structures), [survey.structures, edits.structures]);
  const proposal = useMemo(
    () => (project.id === GREENBANK_PROJECT_ID ? proposePlanFits(state.photoMeta, project.id) : []),
    [state.photoMeta, project.id],
  );
  const acceptedFits = useMemo(() => state.planFits[project.id] ?? {}, [state.planFits, project.id]);
  const acceptedOn = Object.keys(acceptedFits).length > 0;
  const [showGhosts, setShowGhosts] = useState(true);
  const [fitBarOpen, setFitBarOpen] = useState(true);
  const [fitToast, setFitToast] = useState<string | null>(null);
  const previewStructures = useMemo(
    () => structuresOnGround(framed, survey.structures, {}, proposal, edits.structures),
    [framed, survey.structures, proposal, edits.structures],
  );
  const displayStructures = useMemo(
    () => structuresOnGround(framed, survey.structures, acceptedOn ? acceptedFits : {}, proposal, edits.structures),
    [acceptedOn, framed, survey.structures, acceptedFits, proposal, edits.structures],
  );
  const ghosts = useMemo(
    () => (showGhosts ? movedGhosts(displayStructures, previewStructures) : []),
    [showGhosts, displayStructures, previewStructures],
  );
  const flagged = useMemo(() => flaggedPits(), []);
  const logs = useMemo(
    () =>
      stateLogs
        .filter((record) => record.projectId === project.id)
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [stateLogs, project.id],
  );
  const progress = useMemo(() => lineProgress({ ...survey, structures: framed }, logs), [survey, framed, logs]);
  const mode = scene === 'ground' ? 'ground' : scene === '3d' ? '3d' : '2d';
  function chooseMode(next: '2d' | '3d' | 'ground') {
    const hash = next === 'ground' ? '#/project/3d-map' : next === '3d' ? '#/project/3d' : '#/project';
    if (window.location.hash !== hash) window.location.hash = hash;
  }
  const native3d = mode === '3d' && projectId === GREENBANK_PROJECT_ID;
  const [prefs, setPrefs] = useState<MapPrefs>(() => loadPrefs());
  const prefsRef = useRef(prefs);
  const [aligning, setAligning] = useState(false);
  const [pick, setPick] = useState<{ kind: 'pit' | 'pipe'; id: string } | null>(null);
  const [selectedLine, setSelectedLine] = useState<string | null>(null);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  const [controlId, setControlId] = useState<string | null>(null);
  const [visualsOpen, setVisualsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [searchFocus, setSearchFocus] = useState(false);
  const [importOpen, setImportOpen] = useState(() => {
    try {
      return sessionStorage.getItem('ffh-open-import') === '1';
    } catch {
      return false;
    }
  });
  const [imports, setImports] = useState<SiteDataset[]>(() => loadLocalImports());
  const [levelId, setLevelId] = useState<string | null>(null);
  const [arStream, setArStream] = useState<MediaStream | null>(null);
  const [arDemoOn, setArDemoOn] = useState(false);
  const [arNote, setArNote] = useState('');
  const arStreamRef = useRef<MediaStream | null>(null);
  useEffect(() => () => {
    arStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);
  function closeAr() {
    arStreamRef.current?.getTracks().forEach((track) => track.stop());
    arStreamRef.current = null;
    setArStream(null);
    setArDemoOn(false);
  }
  function openAr() {
    setArNote('');
    if (readArDemo()) {
      setArDemoOn(true);
      return;
    }
    const compass = requestCompassPermission();
    openEnvironmentCamera().then(
      (stream) => {
        void compass;
        arStreamRef.current?.getTracks().forEach((track) => track.stop());
        arStreamRef.current = stream;
        setArStream(stream);
      },
      () => {
        void compass;
        setArNote('No camera on this device. The AR view needs the rear camera, so the map stays as it is.');
      },
    );
  }
  useEffect(() => {
    try {
      sessionStorage.removeItem('ffh-open-import');
    } catch {
      // The flag is only a hint to open the importer.
    }
    const open = () => setImportOpen(true);
    window.addEventListener('ffh-import', open);
    return () => window.removeEventListener('ffh-import', open);
  }, []);
  useEffect(() => {
    if (!photoId) return;
    document.querySelector('.map-stage, .site-map')?.scrollIntoView({ block: 'center' });
  }, [photoId]);
  const bounds = surveyBounds(framed);
  const alignment = bounds ? resolvedAlignment(prefs, project.id, bounds) : null;
  const offset = projectOffset(prefs, project.id);
  function updatePrefs(next: MapPrefs) {
    prefsRef.current = next;
    setPrefs(next);
    savePrefs(next);
  }
  function editOffset(edit: (current: OverlayOffset) => OverlayOffset) {
    const prev = prefsRef.current;
    updatePrefs(withProjectOffset(prev, project.id, edit(projectOffset(prev, project.id))));
  }
  function visible(id: string) {
    const groupOnly = OVERLAY_GROUPS.some((group) => group.id === id) && !survey.lines.some((line) => line.id === id);
    if (groupOnly) return prefs.groups[id] !== false;
    if (id === 'diary' || id === 'site' || id === 'esc' || id === 'catchments') return prefs.groups[id] !== false;
    const line = survey.lines.find((item) => item.id === id);
    const group = line?.group === 'catchment' ? 'catchments' : line?.group;
    if (group && prefs.groups[group] === false) return false;
    return prefs.lines[id] !== false;
  }
  const byId = new Map(framed.map((row) => [row.id, row]));
  const latest = logs.find((record) => record.work?.box);
  const areas = useMemo(
    () =>
      logs
        .filter((record) => record.work?.box)
        .map((record) => ({ id: record.id, box: record.work!.box!, latest: record.id === latest?.id })),
    [logs, latest?.id],
  );
  const pins = useMemo(() => {
    const merged = new Map<string, { id: string; e: number; n: number; photoId: string; tag?: string; offsite?: boolean }>();
    for (const record of logs) {
      for (const pin of record.pins ?? []) {
        if (pin.e == null || pin.n == null) continue;
        const fitted = pin.structureId ? displayStructures.find((row) => row.id === pin.structureId) : undefined;
        const e = fitted?.e ?? pin.e;
        const n = fitted?.n ?? pin.n;
        merged.set(pin.photoId, { id: pin.photoId, e, n, photoId: pin.photoId, tag: pin.structureId ? `pit ${pin.structureId}` : undefined });
      }
    }
    const shots = Object.entries(state.photoMeta)
      .filter(([, meta]) => meta.projectId === project.id)
      .map(([id, meta]) => ({ id, meta }));
    for (const pin of pinsForPhotos(shots, displayStructures, survey.pipes)) {
      const existing = merged.get(pin.photoId);
      merged.set(pin.photoId, {
        id: pin.photoId,
        e: pin.e,
        n: pin.n,
        photoId: pin.photoId,
        tag: pin.offsite ? '' : pin.tag || existing?.tag,
        offsite: pin.offsite,
      });
    }
    return [...merged.values()];
  }, [logs, state.photoMeta, project.id, displayStructures, survey.pipes]);
  const gallery = useMemo(() => collectGallery(state.logs, state.photoMeta, project.id), [state.logs, state.photoMeta, project.id]);
  const focus = useMemo(() => {
    const photo = gallery.find((item) => item.id === photoId && item.latitude != null && item.longitude != null);
    return photo ? { latitude: photo.latitude as number, longitude: photo.longitude as number } : null;
  }, [gallery, photoId]);
  const geoPins = useMemo(
    () =>
      gallery.flatMap((item) =>
        item.latitude == null || item.longitude == null || pins.some((pin) => pin.photoId === item.id)
          ? []
          : [{ id: item.id, photoId: item.id, latitude: item.latitude, longitude: item.longitude }],
      ),
    [gallery, pins],
  );
  const active = [...(pick ? [pick.id] : []), ...(photoId ? [photoId] : [])];
  const showSatellite = prefs.backdrop === 'satellite' || focus != null;
  const levels = useMemo(
    () =>
      logs.flatMap((record) => record.heights ?? []).map((pin) => {
        const local = wgsToLocal(pin.latitude, pin.longitude);
        return { ...pin, localE: local.e, localN: local.n };
      }),
    [logs],
  );
  const projectImports = imports.filter((item) => item.projectId === project.id);
  const selectedLevel = levels.find((pin) => pin.id === levelId) ?? null;
  function setBackdrop(id: BackdropId) {
    updatePrefs({ ...prefsRef.current, backdrop: id, satellite: id === 'satellite', renderBase: id === 'topdown' || id === 'cutfill' });
  }
  function openOptions(search = false) {
    setSearchFocus(search);
    setOptionsOpen(true);
  }
  function closeOptions() {
    setOptionsOpen(false);
    setSearchFocus(false);
  }
  const layerCount =
    OVERLAY_GROUPS.filter((group) => visible(group.id)).length +
    PLAN_SHEETS.filter((sheet) => prefs.sheets[sheet.id]).length +
    ARCOS_LAYERS.filter((layer) => prefs.arcos[layer.id]).length +
    (prefs.showPlan ? 1 : 0);
  const mapActions = {
    optionsOpen,
    onOptions: () => openOptions(false),
    onSearch: () => openOptions(true),
    layerCount,
  };
  const stormLines = survey.lines.filter((line) => line.group === 'stormwater');

  const selectedPipe = pick?.kind === 'pipe' ? survey.pipes.find((pipe) => pipe.id === pick.id) : undefined;
  const selectedPit = pick?.kind === 'pit' ? displayStructures.find((row) => row.id === pick.id) : undefined;
  const marker: SiteMarker | null = (() => {
    if (selectedPit?.e != null && selectedPit.n != null) {
      const mga = toMga(selectedPit.e, selectedPit.n);
      return { mgaE: mga.e, mgaN: mga.n, rl: selectedPit.surface, label: selectedPit.id };
    }
    if (selectedLevel) return { mgaE: selectedLevel.easting, mgaN: selectedLevel.northing, rl: selectedLevel.rl, label: 'Level pin' };
    const photoPin = pins.find((item) => item.photoId === (openPhoto ?? photoId));
    if (!photoPin) return null;
    const mga = toMga(photoPin.e, photoPin.n);
    return { mgaE: mga.e, mgaN: mga.n, rl: null, label: 'Photo pin' };
  })();

  const overlay = (
    <OverlayPanel
      prefs={prefs}
      stormLines={stormLines.map((line) => line.id)}
      selectedLine={selectedLine}
      onSelectLine={setSelectedLine}
      visible={visible}
      onChange={updatePrefs}
      aligning={aligning}
      offset={offset}
      onAlign={() => setAligning((value) => !value)}
      onNudge={(east, north) => editOffset((current) => nudgeOffset(current, east, north))}
      onRotate={(delta) => editOffset((current) => rotateOffset(current, delta))}
      onScale={(factor) => editOffset((current) => scaleOffset(current, factor))}
      onReset={() => editOffset(() => ZERO_OFFSET)}
      focusSearch={searchFocus}
    />
  );

  useEffect(() => {
    const open = () => setDetailsOpen(true);
    window.addEventListener('ffh-details', open);
    return () => window.removeEventListener('ffh-details', open);
  }, []);
  useEffect(() => {
    setFitBarOpen(!acceptedOn);
  }, [acceptedOn, project.id]);
  useEffect(() => {
    if (!fitToast) return;
    const timer = window.setTimeout(() => setFitToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [fitToast]);
  function acceptFit(drawing: string, transform: PlanTransform) {
    update((prev) => ({
      ...prev,
      planFits: {
        ...prev.planFits,
        [project.id]: { ...prev.planFits[project.id], [drawing]: transform },
      },
    }));
    setFitToast('Fit saved');
    setFitBarOpen(false);
  }
  function resetFit(drawing: string) {
    update((prev) => {
      const next = { ...prev.planFits[project.id] };
      delete next[drawing];
      return { ...prev, planFits: { ...prev.planFits, [project.id]: next } };
    });
    setFitToast('Fit cleared');
    setFitBarOpen(true);
  }

  return (
    <ArLaunchProvider onOpen={openAr}>
    <div className="map-shell">
      <div id="map-status" />
      <div className="map-page">
      <div className={native3d || mode === 'ground' ? 'project-stage map-bleed scene-3d' : 'project-stage map-bleed'}>
      {mode === 'ground' ? (
        <Suspense fallback={<ThreeFallback onFlat={() => chooseMode('2d')} />}>
          <JobMap3D onMode={chooseMode} />
        </Suspense>
      ) : null}
      {mode === '2d' && showSatellite && alignment ? (
        <SatellitePlan
          structures={displayStructures}
          pipes={survey.pipes}
          ghosts={ghosts}
          visible={visible}
          areas={areas}
          pins={pins}
          geoPins={geoPins}
          focus={focus}
          activeIds={active}
          sheets={prefs.sheets}
          opacity={prefs.opacity}
          alignment={alignment}
          aligning={aligning}
          arcos={prefs.arcos}
          highlightLine={selectedLine}
          onStructure={(id) => {
            const row = framed.find((item) => item.id === id);
            if (row) setSelectedLine(row.line);
            setPick({ kind: 'pit', id });
          }}
          onPipe={(id) => {
            const pipe = survey.pipes.find((item) => item.id === id);
            if (pipe) setSelectedLine(pipe.line);
            setPick({ kind: 'pipe', id });
          }}
          onPin={setOpenPhoto}
          onArea={(id) => {
            window.location.hash = `#/logs/diary/${id}`;
          }}
          onNudge={(east, north) => editOffset((current) => nudgeOffset(current, east, north))}
          levels={levels}
          imports={projectImports}
          showLevels={visible('levels')}
          showImports={visible('imports')}
          onLevel={setLevelId}
          onBackdrop={setBackdrop}
          onImport={() => setImportOpen(true)}
          onVisuals={() => setVisualsOpen(true)}
          viewMode="2d"
          onViewMode={chooseMode}
          {...mapActions}
        />
      ) : null}
      {mode === '2d' && !showSatellite ? (
        <SiteMap
          structures={displayStructures}
          pipes={survey.pipes}
          ghosts={ghosts}
          visible={visible}
          areas={areas}
          pins={pins}
          activeIds={active}
          activeBox={null}
          sheets={prefs.sheets}
          opacity={prefs.opacity}
          renderBase={prefs.renderBase}
          showPlan={prefs.showPlan}
          arcos={prefs.arcos}
          onControl={setControlId}
          mode="browse"
          highlightLine={selectedLine}
          onStructure={(id) => {
            const row = framed.find((item) => item.id === id);
            if (row) setSelectedLine(row.line);
            setPick({ kind: 'pit', id });
          }}
          onPipe={(id) => {
            const pipe = survey.pipes.find((item) => item.id === id);
            if (pipe) setSelectedLine(pipe.line);
            setPick({ kind: 'pipe', id });
          }}
          onArea={(id) => {
            window.location.hash = `#/logs/diary/${id}`;
          }}
          onPin={setOpenPhoto}
          backdrop={prefs.backdrop === 'satellite' ? 'topdown' : prefs.backdrop}
          levels={levels}
          imports={projectImports}
          showLevels={visible('levels')}
          showImports={visible('imports')}
          onLevel={setLevelId}
          onBackdrop={setBackdrop}
          onImport={() => setImportOpen(true)}
          onVisuals={() => setVisualsOpen(true)}
          viewMode="2d"
          onViewMode={chooseMode}
          {...mapActions}
        />
      ) : null}
      {native3d ? (
        <Suspense fallback={<ThreeFallback onFlat={() => chooseMode('2d')} />}>
          <NativeSiteMap
            onMode={chooseMode}
            pin={marker}
            photoPins={pins.map((pin) => {
              const mga = toMga(pin.e, pin.n);
              return { id: pin.photoId, mgaE: mga.e, mgaN: mga.n, label: pin.tag || 'Photo' };
            })}
            onPhoto={setOpenPhoto}
            optionsOpen={optionsOpen}
            onOptions={() => openOptions(false)}
            onSearch={() => openOptions(true)}
          />
        </Suspense>
      ) : null}
      {mode === '3d' && !native3d ? (
        <Suspense fallback={<ThreeFallback onFlat={() => chooseMode('2d')} />}>
          <SiteView3D
            structures={displayStructures}
            pipes={survey.pipes}
            visible={visible}
            layerKey={`${JSON.stringify(prefs.groups)}|${JSON.stringify(prefs.lines)}|${JSON.stringify(prefs.arcos)}`}
            arcos={prefs.arcos}
            activeIds={active}
            onPipe={(id) => setPick({ kind: 'pipe', id })}
            onShowPlan={() => chooseMode('2d')}
            pins={pins}
            onPin={setOpenPhoto}
            {...mapActions}
          />
        </Suspense>
      ) : null}
      {controlId || selectedLevel || selectedPit || selectedPipe || photoId ? (
        <div className="map-inspect">
          {controlId ? <ArcosReadout stringId={controlId} onClose={() => setControlId(null)} /> : null}
          {selectedLevel ? (
            <LevelCard
              pin={selectedLevel}
              href={`#/logs/diary/${logs.find((record) => record.heights?.some((pin) => pin.id === selectedLevel.id))?.id ?? 'today'}`}
              onClose={() => setLevelId(null)}
            />
          ) : null}
          {selectedPit ? <StructureCard row={selectedPit} logs={logsForStructure(logs, selectedPit.id)} /> : null}
          {selectedPipe ? <PipeCard pipe={selectedPipe} byId={byId} logs={logsForLine(logs, selectedPipe.line)} /> : null}
          {photoId ? <PhotoSpot id={photoId} /> : null}
        </div>
      ) : null}
      </div>
      </div>
      {mode !== 'ground' && proposal.length > 0 ? (
        fitBarOpen ? (
          <PlanFitBar
            fits={proposal}
            accepted={acceptedFits}
            showGhosts={showGhosts}
            onToggleGhosts={() => setShowGhosts((value) => !value)}
            onAccept={acceptFit}
            onReset={resetFit}
          />
        ) : (
          <div className="plan-fit-chip">
            <span>Fit saved</span>
            <button type="button" onClick={() => setFitBarOpen(true)}>Edit</button>
            <button type="button" onClick={() => proposal[0] && resetFit(proposal[0].drawing)}>Reset</button>
          </div>
        )
      ) : null}
      {fitToast ? <p className="fit-toast" role="status">{fitToast}</p> : null}
      <MapOptionsSheet open={optionsOpen} onClose={closeOptions}>
        <div id="map-options-slot" />
        <div id="map-options-extra" />
        {overlay}
        <div className="row">
          <button type="button" className="btn" onClick={() => { closeOptions(); setImportOpen(true); }}>
            Import Trimble folder
          </button>
          <button type="button" className="btn" onClick={() => { closeOptions(); setVisualsOpen(true); }}>
            3D site visuals
          </button>
        </div>
        <ArcosNotes layers={prefs.arcos} />
      </MapOptionsSheet>
      <div id="map-dock" />
      <section className={detailsOpen ? 'map-dossier open' : 'map-dossier'}>
      <button type="button" className="btn" onClick={() => setDetailsOpen(false)}>Close</button>
      <a className="back" href="#/">
        Home
      </a>
      <header>
        <p className="kicker">Project</p>
        <h1>{project.name}</h1>
        <p>
          {[project.client, project.place || 'No site address', project.number ? `No. ${project.number}` : '']
            .filter(Boolean)
            .join(' · ')}
        </p>
      </header>
      <p className={flagged.length > 0 ? 'callout warn' : 'fine'}>
        {flagged.length > 0
          ? `${flagged.length} pits are highlighted. The plan pixel and the long-section setout disagree by more than 4.5 m.`
          : 'Plan check: every read pit agrees with its long-section setout.'}
      </p>
      {flagged.length > 0 ? (
        <details className="tuck">
          <summary>Flagged pits</summary>
          <div className="stack">
            {flagged.map((pit) => (
              <p key={pit.id} className="fine">
                <strong>{pit.id}</strong> · {pit.plan_vs_setout_m?.toFixed(1)} m · {pit.flag}
              </p>
            ))}
          </div>
        </details>
      ) : null}
      {project.id === GREENBANK_PROJECT_ID ? <p className="fine">{lotFitLabel()}</p> : null}
      {project.id === GREENBANK_PROJECT_ID ? (
        <p className="fine">1/1J and 2/1J are drawn from a field correction ({CORRECTION_NOTE}). The surveyed setout is unchanged.</p>
      ) : null}
      <div className="row">
        <label className="field grow">
          <span className="sr">Switch project</span>
          <select value={project.id} onChange={(event) => select(event.target.value)}>
            {state.projects.map((item) => (
              <option key={item.id} value={item.id}>
                {projectLabel(item)}
              </option>
            ))}
          </select>
        </label>
        <a className="btn" href="#/projects/new">
          New
        </a>
      </div>
      {visible('catchments') ? (
        <p className="fine">Catchments {survey.catchments.join(', ')} are on OPW-C-411 and C-412. Boundaries are not set out here.</p>
      ) : null}
      {visible('photos') && !showSatellite ? <p className="fine">Photo locations sit on the satellite view.</p> : null}
      {openPhoto ? <OpenedPhoto id={openPhoto} onClose={() => setOpenPhoto(null)} /> : null}
      <section className="stack">
        <h2>Overall plan</h2>
        <p className="fine">
          {progressPercent(progress)}% of the stormwater lines. {survey.projectNumber}.
        </p>
        {progress.map((line) => (
          <a key={line.id} className="list-link" href={`#/project/line/${encodeURIComponent(line.id)}`}>
            <strong>
              {line.name}
              {!line.covered ? <span className="pill due"> No sheet</span> : null}
              <span className={line.status ? 'pill ok' : 'pill'}> {statusLabel(line.status)}</span>
            </strong>
            <span className="fine">
              {line.structures} structures · {formatMetres(line.length || null)}
            </span>
          </a>
        ))}
      </section>
      <section className="stack">
        <div className="row">
          <h2>Daily logs</h2>
          <a className="btn small" href="#/project/photos">
            Photos
          </a>
          <a className="btn small" href="#/project/levels">
            Levels
          </a>
        </div>
        {logs.length === 0 ? <p className="card">No daily logs on this project yet.</p> : null}
        {logs.map((record) => (
          <a key={record.id} className="list-link" href={`#/logs/diary/${record.id}`}>
            <strong>{record.date}</strong>
            <span className="fine">{record.work?.lineIds.length ? record.work.lineIds.join(', ') : 'No work area'}</span>
            <DocMarks record={record} />
          </a>
        ))}
      </section>
      <details className="tuck">
        <summary>Drawing list</summary>
        <div className="stack">
          {DRAWINGS.map((drawing) => (
            <p key={drawing.id}>
              <strong>{drawing.number || drawing.title}</strong>
              {drawing.number ? ` · ${drawing.title}` : ''}
              {drawing.revision ? ` · rev ${drawing.revision}` : ''}
              {drawing.updated ? ` · updated ${drawing.updated}` : ''}
            </p>
          ))}
        </div>
      </details>
      <a className="btn" href={`#/projects/${project.id}`}>
        Edit project details
      </a>
      </section>
      <SiteVisuals
        open={visualsOpen}
        onClose={() => setVisualsOpen(false)}
        onOpenLive={() => {
          setVisualsOpen(false);
          chooseMode('3d');
        }}
      />
      <TrimbleImport
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setImports(loadLocalImports());
        }}
      />
      {arNote ? (
        <div className="ar-fallback callout warn" role="status">
          <strong>Camera unavailable</strong>
          <p>{arNote}</p>
          <button type="button" className="btn small" onClick={() => setArNote('')}>
            Keep the map
          </button>
        </div>
      ) : null}
      {arDemoOn || arStream ? (
        <Suspense fallback={<div className="ar-root"><p className="ar-opening">Opening the camera…</p></div>}>
          <ArCamera
            projectId={project.id}
            structures={displayStructures}
            pipes={survey.pipes}
            lines={survey.lines}
            stream={arStream}
            onClose={closeAr}
            preferredPitIds={preferredTargets(displayStructures, logs).pits}
            preferredLineIds={preferredTargets(displayStructures, logs).lines}
          />
        </Suspense>
      ) : null}
    </div>
    </ArLaunchProvider>
  );
}

function LevelCard({ pin, href, onClose }: { pin: HeightPin; href: string; onClose: () => void }) {
  const when = new Date(pin.at);
  const time = Number.isNaN(when.getTime()) ? pin.at : when.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <article className="card stack">
      <div className="row spread">
        <h2>{pin.note || 'Height pin'}</h2>
        <button type="button" className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <p>
        RL {pin.rl == null ? '—' : `${pin.rl.toFixed(3)} m`}
        <br />
        E {pin.easting.toFixed(3)} · N {pin.northing.toFixed(3)}
      </p>
      <p className="fine">
        MGA2020 zone 56. Horizontal {pin.accuracy == null ? '—' : `±${pin.accuracy.toFixed(2)} m`}. Vertical{' '}
        {pin.verticalAccuracy == null ? '—' : `±${pin.verticalAccuracy.toFixed(2)} m`}. Pole {pin.poleHeight.toFixed(2)} m. {time}.
      </p>
      <a className="btn" href={href}>
        Open daily log
      </a>
    </article>
  );
}

function DocMarks({ record }: { record: LogRecord }) {
  return (
    <span className="row">
      <Mark ids={record.prestartPhotoIds} label="Prestart" />
      <Mark ids={record.costingPhotoIds} label="Costing" />
    </span>
  );
}

function Mark({ ids, label }: { ids: string[] | undefined; label: string }) {
  const ok = (ids?.length ?? 0) > 0;
  return <span className={ok ? 'pill ok' : 'pill due'}>{ok ? `✓ ${label}` : `${label} missing`}</span>;
}

function StructureCard({ row, logs }: { row: StructureRow; logs: LogRecord[] }) {
  return (
    <article className="card stack">
      <h2>
        {row.id}
        {pitIsFlagged(row.id) ? <span className="pill due"> Check setout</span> : null}
      </h2>
      {pitIsFlagged(row.id) ? <p className="fine">{flaggedPits().find((pit) => pit.id === row.id)?.flag}</p> : null}
      {row.correction ? (
        <p className="fine">
          Field correction, not the surveyed setout. {row.correction.note}. Surveyed was E {row.correction.surveyE} N {row.correction.surveyN}.
        </p>
      ) : null}
      {row.planFit ? <p className="fine">{row.planFit.note}</p> : null}
      <p>
        {row.type || 'Structure'}
        {row.size ? ` ${row.size}` : ''} · {row.line}
        {row.verified ? '' : ' · check this figure'}
      </p>
      <p className="fine">
        E {row.e ?? 'Unknown'} · N {row.n ?? 'Unknown'}
        <br />
        Surface {row.surface ?? 'Unknown'} · Invert {row.invert ?? 'Unknown'}
      </p>
      <a className="btn" href={`#/project/line/${encodeURIComponent(row.line)}`}>
        Open line {row.line}
      </a>
      {logs.map((record) => (
        <a key={record.id} href={`#/logs/diary/${record.id}`}>
          {record.date}
        </a>
      ))}
      {logs.length === 0 ? <p className="fine">No daily log on this pit yet.</p> : null}
    </article>
  );
}

function PipeCard({
  pipe,
  byId,
  logs,
}: {
  pipe: PipeRow;
  byId: Map<string, StructureRow>;
  logs: LogRecord[];
}) {
  const from = byId.get(pipe.from);
  const to = byId.get(pipe.to);
  return (
    <article className="card stack">
      <h2>
        {pipe.from} to {pipe.to}
      </h2>
      <p>
        Line {pipe.line}
        {pipe.verified ? '' : ' · check this figure'}
      </p>
      <p className="fine">
        {pipe.diameter ? `${pipe.diameter} mm` : 'Size not read'} {pipe.material}
        {pipe.grade != null ? ` · ${pipe.grade}%` : ''} · {formatMetres(pipeLength(pipe, byId))}
      </p>
      <p className="fine">
        Invert {from?.invert ?? 'Unknown'} to {to?.invert ?? 'Unknown'} · depth {from?.surface != null && from.invert != null ? `${(from.surface - from.invert).toFixed(2)} m` : 'Unknown'}
      </p>
      <a className="btn" href={`#/project/line/${encodeURIComponent(pipe.line)}`}>
        Open line {pipe.line}
      </a>
      {logs.map((record) => (
        <a key={record.id} href={`#/logs/diary/${record.id}`}>
          {record.date}
          {record.notes ? ` · ${record.notes}` : ''}
        </a>
      ))}
    </article>
  );
}

function quantity(label: string): string {
  return EARTHWORKS_QUANTITIES.find((row) => row.label === label)?.value ?? 'Unknown';
}

function EarthworksLegend() {
  const cuts = EARTHWORKS_BANDS.filter((band) => band.kind === 'cut').slice().reverse();
  const fills = EARTHWORKS_BANDS.filter((band) => band.kind === 'fill');
  return (
    <details className="ew-legend">
      <summary>
        {EARTHWORKS_SHEET.number} earthworks key
      </summary>
      <div className="ew-key">
        <BandColumn title="Cut" bands={cuts} />
        <BandColumn title="Fill" bands={fills} />
      </div>
      <table className="ew-table">
        <caption className="sr">OPW-C-201 solid volumes</caption>
        <tbody>
          <tr>
            <th scope="row">Topsoil</th>
            <td>{quantity('Topsoil strip depth')} over {quantity('Topsoil strip area')}</td>
            <td>{quantity('Topsoil strip volume')}</td>
          </tr>
          <tr>
            <th scope="row">Cut</th>
            <td>Solid volume</td>
            <td>{quantity('Earthworks cut').replace(/^−/, '')}</td>
          </tr>
          <tr>
            <th scope="row">Fill</th>
            <td>Solid volume</td>
            <td>{quantity('Earthworks fill')}</td>
          </tr>
          <tr>
            <th scope="row">Balance, excl. topsoil</th>
            <td>Fill minus cut</td>
            <td>{quantity('Balance (excl. topsoil)')}</td>
          </tr>
        </tbody>
      </table>
      <p className="fine">{EARTHWORKS_NOTES[0]} {EARTHWORKS_NOTES[1]}</p>
    </details>
  );
}

function BandColumn({ title, bands }: { title: string; bands: typeof EARTHWORKS_BANDS }) {
  return (
    <div className="ew-col">
      <h3>{title}</h3>
      {bands.map((band) => (
        <span key={band.id} className="ew-row">
          <i style={{ background: band.color }} />
          <span>{band.label.replace(/^(Cut|Fill)\s+/, '').replace(' or greater', '').replace(/^(\d+\.\d+)\s*m$/, '≥ $1 m')}</span>
        </span>
      ))}
    </div>
  );
}

function PhotoSpot({ id }: { id: string }) {
  const photo = useGalleryPhoto(id);
  if (!photo) return null;
  return (
    <article className="card stack">
      <PhotoView id={photo.displayId} />
      <p>
        <strong>{photo.entryLabel}</strong>
        <br />
        {photo.area}
        <br />
        {photo.stampWhen}
        <br />
        {photo.featureLabel ? (
          <>
            {photo.featureLabel}
            <br />
          </>
        ) : null}
        {photo.placeLabel}
      </p>
      {photo.featureLabel ? <PhotoNoteEditor photoId={photo.id} /> : null}
      <a className="btn" href={`#/logs/${photo.logId}/${photo.entryId}`}>
        Open log
      </a>
    </article>
  );
}

function useGalleryPhoto(id: string) {
  const { state } = useAppState();
  const { project } = useCurrentProject();
  return collectGallery(state.logs, state.photoMeta, project.id).find((item) => item.id === id);
}

function OpenedPhoto({ id, onClose }: { id: string; onClose: () => void }) {
  const { state } = useAppState();
  const photo = useGalleryPhoto(id);
  return (
    <div className="lightbox" role="dialog" aria-label="Photo">
      <div className="sheet-bar">
        <button type="button" className="back-arrow" data-back aria-label="Back" onClick={onClose}>←</button>
        <button type="button" className="btn" data-close onClick={onClose}>Close</button>
      </div>
      <PhotoView id={photo?.displayId || state.photoMeta[id]?.stampedId || id} large />
      {photo ? (
        <p className="gallery-cap">
          <strong>{photo.entryLabel}</strong>
          <span>{photo.area}</span>
          <span>{photo.stampWhen}</span>
          <span>{photo.placeLabel}</span>
          {photo.featureLabel ? <span>{photo.featureLabel}</span> : null}
        </p>
      ) : null}
      {photo?.featureLabel ? <PhotoNoteEditor photoId={id} /> : null}
      {photo ? (
        <a className="btn" href={`#/logs/${photo.logId}/${photo.entryId}`}>
          Open log
        </a>
      ) : null}
    </div>
  );
}

function LevelsLink() {
  return <SurveyEditor />;
}

function OverlayPanel({
  prefs,
  stormLines,
  selectedLine,
  onSelectLine,
  visible,
  onChange,
  aligning,
  offset,
  onAlign,
  onNudge,
  onRotate,
  onScale,
  onReset,
  focusSearch = false,
}: {
  prefs: MapPrefs;
  stormLines: string[];
  selectedLine: string | null;
  onSelectLine: (id: string | null) => void;
  visible: (id: string) => boolean;
  onChange: (next: MapPrefs) => void;
  aligning: boolean;
  offset: OverlayOffset;
  onAlign: () => void;
  onNudge: (east: number, north: number) => void;
  onRotate: (delta: number) => void;
  onScale: (factor: number) => void;
  onReset: () => void;
  focusSearch?: boolean;
}) {
  function toggleGroup(id: string) {
    onChange({ ...prefs, groups: { ...prefs.groups, [id]: !visible(id) } });
  }
  function toggleSheet(id: string) {
    onChange({ ...prefs, sheets: { ...prefs.sheets, [id]: !prefs.sheets[id] } });
  }
  function all(on: boolean) {
    onChange({
      ...prefs,
      groups: Object.fromEntries(OVERLAY_GROUPS.map((item) => [item.id, on])),
      lines: Object.fromEntries(stormLines.map((id) => [id, on])),
      sheets: Object.fromEntries(PLAN_SHEETS.map((sheet) => [sheet.id, on])),
      satellite: on,
    });
  }
  return (
    <section className="stack" aria-label="Overlays">
      <div className="layer-bar">
        <button type="button" className="btn small" onClick={() => all(true)}>
          All on
        </button>
        <button type="button" className="btn small" onClick={() => all(false)}>
          All off
        </button>
        <button type="button" className={`btn small ${prefs.backdrop === 'topdown' ? 'primary' : ''}`} aria-pressed={prefs.backdrop === 'topdown'} onClick={() => onChange({ ...prefs, backdrop: 'topdown', renderBase: true, satellite: false })}>
          Top-down
        </button>
        <button type="button" className={`btn small ${prefs.backdrop === 'cutfill' ? 'primary' : ''}`} aria-pressed={prefs.backdrop === 'cutfill'} onClick={() => onChange({ ...prefs, backdrop: 'cutfill', renderBase: true, satellite: false })}>
          Cut / fill
        </button>
        <button type="button" className={`btn small ${prefs.showPlan ? 'primary' : ''}`} aria-pressed={prefs.showPlan} onClick={() => onChange({ ...prefs, showPlan: !prefs.showPlan })}>
          Plan
        </button>
        <button type="button" className={`btn small ${prefs.backdrop === 'satellite' ? 'primary' : ''}`} aria-pressed={prefs.backdrop === 'satellite'} onClick={() => onChange({ ...prefs, backdrop: 'satellite', satellite: true })}>
          Imagery
        </button>
        <button type="button" className={`btn small ${prefs.backdrop === 'none' ? 'primary' : ''}`} aria-pressed={prefs.backdrop === 'none'} onClick={() => onChange({ ...prefs, backdrop: 'none', renderBase: false, satellite: false })}>
          Grid
        </button>
      </div>
      <label className="field">
        <span>Sheet opacity {Math.round(prefs.opacity * 100)}%</span>
        <input
          className="opacity"
          type="range"
          min={0}
          max={100}
          value={Math.round(prefs.opacity * 100)}
          aria-label="Sheet opacity"
          onChange={(event) => onChange({ ...prefs, opacity: Number(event.target.value) / 100 })}
        />
      </label>
      <div className="layer-bar" aria-label="Arcos layers">
        {ARCOS_LAYERS.map((layer) => (
          <button
            key={layer.id}
            type="button"
            className={`btn small ${prefs.arcos[layer.id] ? 'primary' : ''}`}
            aria-pressed={prefs.arcos[layer.id] === true}
            onClick={() => onChange({ ...prefs, arcos: { ...prefs.arcos, [layer.id]: !prefs.arcos[layer.id] } })}
          >
            {layer.label}
          </button>
        ))}
      </div>
      <div className="layer-bar">
        {OVERLAY_GROUPS.map((group) => (
          <button key={group.id} type="button" className={`btn small ${visible(group.id) ? 'primary' : ''}`} aria-pressed={visible(group.id)} onClick={() => toggleGroup(group.id)}>
            {group.label}
          </button>
        ))}
      </div>
      {prefs.satellite ? (
        <div className="stack">
          <button type="button" className={`btn ${aligning ? 'primary' : ''}`} onClick={onAlign}>
            {aligning ? 'Done aligning' : 'Align to satellite'}
          </button>
          {offsetIsMoved(offset) && !aligning ? <p className="align-readout">Offset {offsetSummary(offset)}</p> : null}
          {aligning ? <AlignPad offset={offset} onNudge={onNudge} onRotate={onRotate} onScale={onScale} onReset={onReset} /> : null}
        </div>
      ) : null}
      <PipeSelector lines={stormLines} prefs={prefs} selectedLine={selectedLine} visible={visible} onChange={onChange} onSelectLine={onSelectLine} onToggleSheet={toggleSheet} focusSearch={focusSearch} />
      {visible('earthworks') ? <EarthworksLegend /> : null}
    </section>
  );
}

function lineBuckets(ids: string[]): { title: string; ids: string[] }[] {
  const buckets = new Map<string, string[]>();
  for (const id of ids) {
    const trunk = id.startsWith('TG') ? 'TG lines' : id.match(/^\d+/)?.[0];
    const title = trunk && trunk !== 'TG lines' ? `Line ${trunk}` : trunk || 'Other';
    const list = buckets.get(title) ?? [];
    list.push(id);
    buckets.set(title, list);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([title, list]) => ({ title, ids: list }));
}

function PipeSelector({
  lines,
  prefs,
  selectedLine,
  visible,
  onChange,
  onSelectLine,
  onToggleSheet,
  focusSearch = false,
}: {
  lines: string[];
  prefs: MapPrefs;
  selectedLine: string | null;
  visible: (id: string) => boolean;
  onChange: (next: MapPrefs) => void;
  onSelectLine: (id: string | null) => void;
  onToggleSheet: (id: string) => void;
  focusSearch?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [keyOpen, setKeyOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!focusSearch) return;
    setKeyOpen(true);
    const timer = window.setTimeout(() => searchRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [focusSearch]);
  const needle = query.trim().toLowerCase();
  const shown = lines.filter((id) => !needle || id.toLowerCase().includes(needle));
  const sheets = PLAN_SHEETS.filter((sheet) => !needle || sheet.label.toLowerCase().includes(needle) || sheet.id.toLowerCase().includes(needle));
  const lineCount = shown.length;
  function setGroup(ids: string[], on: boolean) {
    const next = { ...prefs.lines };
    for (const id of ids) next[id] = on;
    onChange({ ...prefs, lines: next });
  }
  return (
    <details className="tuck" open={keyOpen} onToggle={(event) => setKeyOpen(event.currentTarget.open)}>
      <summary>
        Site key
        <span className="fine">{lineCount + sheets.length}</span>
      </summary>
      <input ref={searchRef} value={query} placeholder="Search lines and sheets" aria-label="Search pipe lines and drawing sheets" onChange={(event) => setQuery(event.target.value)} />
      {selectedLine ? (
        <p className="fine">
          {selectedLine} is selected. Other runs are dimmed.{' '}
          <button type="button" className="btn small" onClick={() => onSelectLine(null)}>
            Clear
          </button>{' '}
          <a href={`#/project/line/${encodeURIComponent(selectedLine)}`}>Open {selectedLine}</a>
        </p>
      ) : null}
      {lineBuckets(shown).map((group) => {
        const onCount = group.ids.filter((id) => visible(id)).length;
        return (
          <details key={group.title} className="key-group">
            <summary>
              {group.title}
              <span className="fine">{onCount}/{group.ids.length}</span>
            </summary>
            <div className="row">
              <button type="button" className="btn small" onClick={() => setGroup(group.ids, true)}>
                All
              </button>
              <button type="button" className="btn small" onClick={() => setGroup(group.ids, false)}>
                None
              </button>
            </div>
            {group.ids.map((id) => (
              <button
                key={id}
                type="button"
                className={`key-line ${selectedLine === id ? 'on' : ''}`}
                aria-pressed={selectedLine === id}
                onClick={() => {
                  onSelectLine(id);
                  if (!visible(id)) onChange({ ...prefs, lines: { ...prefs.lines, [id]: true } });
                }}
              >
                <span>{id}</span>
                <span>{visible(id) ? 'On' : 'Off'}</span>
              </button>
            ))}
          </details>
        );
      })}
      <details className="key-group">
        <summary>
          Drawing sheets
          <span className="fine">{sheets.length}</span>
        </summary>
        {sheets.map((sheet) => (
          <button key={sheet.id} type="button" className={`key-line ${prefs.sheets[sheet.id] ? 'on' : ''}`} aria-pressed={Boolean(prefs.sheets[sheet.id])} onClick={() => (sheet.map ? onToggleSheet(sheet.id) : undefined)} disabled={!sheet.map}>
            <span>
              {sheet.label}
              {sheet.badge ? <em className="sheet-badge"> {sheet.badge}</em> : null}
            </span>
            <span>{sheet.map ? (prefs.sheets[sheet.id] ? 'On' : 'Off') : 'Drawing only'}</span>
          </button>
        ))}
        <label className="field">
          <span>Sheet opacity {Math.round(prefs.opacity * 100)}%</span>
          <input
            className="opacity"
            type="range"
            min={0}
            max={100}
            value={Math.round(prefs.opacity * 100)}
            onChange={(event) => onChange({ ...prefs, opacity: Number(event.target.value) / 100 })}
          />
        </label>
      </details>
    </details>
  );
}
