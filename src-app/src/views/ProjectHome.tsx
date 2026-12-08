import { useEffect, useMemo, useState } from 'react';
import type { LogRecord } from '../lib/state.ts';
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
import { shiftAlignment } from '../lib/align.ts';
import { EARTHWORKS_BANDS, EARTHWORKS_NOTES, EARTHWORKS_QUANTITIES, EARTHWORKS_SHEET } from '../lib/earthworks.ts';
import { DRAWINGS, OVERLAY_GROUPS, PLAN_SHEETS, loadPrefs, resolvedAlignment, savePrefs, type MapPrefs } from '../lib/mapprefs.ts';
import { collectGallery } from '../lib/gallery.ts';
import { lotFitLabel } from '../lib/cadastre.ts';
import { pitsOutOfPlan, withPlanPositions } from '../lib/planframe.ts';
import { GREENBANK_PROJECT_ID, projectLabel } from '../lib/projects.ts';
import { surveyBounds } from '../lib/survey.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { ProjectGallery } from './Gallery.tsx';
import { MergeProject } from './MergeProject.tsx';
import { PhotoView } from './PhotoView.tsx';
import { SiteMap } from './SiteMap.tsx';
import { IMAGERY_NAME, SatellitePlan } from './SatellitePlan.tsx';
import { SiteView3D } from './SiteView3D.tsx';
import { SurveyEditor } from './SurveyTable.tsx';

export function ProjectHome({ panel, photoId }: { panel: 'map' | 'levels' | 'photos'; photoId: string | null }) {
  const { state } = useAppState();
  const { project, select } = useCurrentProject();
  if (panel === 'photos') return <ProjectGallery logs={state.logs} photoMeta={state.photoMeta} projectId={project.id} />;
  if (panel === 'levels') return <LevelsLink />;
  return <Folder projectId={project.id} select={select} stateLogs={state.logs.diary} edits={state.surveyEdits} photoId={photoId} />;
}

function Folder({
  projectId,
  select,
  stateLogs,
  edits,
  photoId,
}: {
  projectId: string;
  select: (id: string) => void;
  stateLogs: LogRecord[];
  edits: ReturnType<typeof useAppState>['state']['surveyEdits'];
  photoId: string | null;
}) {
  const { state } = useAppState();
  const project = state.projects.find((item) => item.id === projectId) ?? state.projects[0];
  const survey = useMemo(() => applySurvey(edits), [edits]);
  const framed = useMemo(() => withPlanPositions(survey.structures, edits.structures), [survey.structures, edits.structures]);
  const outside = useMemo(() => pitsOutOfPlan(framed), [framed]);
  const logs = useMemo(
    () =>
      stateLogs
        .filter((record) => record.projectId === project.id)
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [stateLogs, project.id],
  );
  const progress = useMemo(() => lineProgress(survey, logs), [survey, logs]);
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [prefs, setPrefs] = useState<MapPrefs>(() => loadPrefs());
  const [aligning, setAligning] = useState(false);
  const [pick, setPick] = useState<{ kind: 'pit' | 'pipe'; id: string } | null>(null);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!photoId) return;
    document.querySelector('.map-stage, .site-map')?.scrollIntoView({ block: 'center' });
  }, [photoId]);
  const bounds = surveyBounds(framed);
  const alignment = bounds ? resolvedAlignment(prefs, bounds) : null;
  function updatePrefs(next: MapPrefs) {
    setPrefs(next);
    savePrefs(next);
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
  const byId = new Map(survey.structures.map((row) => [row.id, row]));
  const latest = logs.find((record) => record.work?.box);
  const areas = useMemo(
    () =>
      logs
        .filter((record) => record.work?.box)
        .map((record) => ({ id: record.id, box: record.work!.box!, latest: record.id === latest?.id })),
    [logs, latest?.id],
  );
  const pins = useMemo(
    () =>
      logs.flatMap((record) =>
        (record.pins ?? [])
          .filter((pin) => pin.e != null && pin.n != null)
          .map((pin) => ({ id: pin.photoId, e: pin.e as number, n: pin.n as number, photoId: pin.photoId })),
      ),
    [logs],
  );
  const gallery = useMemo(() => collectGallery(state.logs, state.photoMeta, project.id), [state.logs, state.photoMeta, project.id]);
  const focus = useMemo(() => {
    const photo = gallery.find((item) => item.id === photoId && item.latitude != null && item.longitude != null);
    return photo ? { latitude: photo.latitude as number, longitude: photo.longitude as number } : null;
  }, [gallery, photoId]);
  const geoPins = useMemo(
    () =>
      gallery.flatMap((item) =>
        item.latitude == null || item.longitude == null ? [] : [{ id: item.id, photoId: item.id, latitude: item.latitude, longitude: item.longitude }],
      ),
    [gallery],
  );
  const active = [...(pick ? [pick.id] : []), ...(photoId ? [photoId] : [])];
  const showSatellite = prefs.satellite || focus != null;
  const stormLines = survey.lines.filter((line) => line.group === 'stormwater');

  const selectedPipe = pick?.kind === 'pipe' ? survey.pipes.find((pipe) => pipe.id === pick.id) : undefined;
  const selectedPit = pick?.kind === 'pit' ? survey.structures.find((row) => row.id === pick.id) : undefined;

  return (
    <div className="stack">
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
        <p className={outside.length > 0 ? 'callout warn' : 'fine'}>
          {outside.length > 0
            ? `Plan check: ${outside.map((flag) => `${flag.id} is ${flag.metres.toFixed(1)} m off the stormwater sheet`).join('. ')}.`
            : 'Plan check: every pit read on the stormwater layout is within 1 m of that sheet.'}
        </p>
        {project.id === GREENBANK_PROJECT_ID ? <p className="fine">{lotFitLabel()}</p> : null}
      </header>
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
      <MergeProject sourceId={project.id} />
      <div className="seg" role="group" aria-label="Map style">
        <button type="button" aria-checked={mode === '2d'} onClick={() => setMode('2d')}>
          2D
        </button>
        <button type="button" aria-checked={mode === '3d'} onClick={() => setMode('3d')}>
          3D
        </button>
      </div>
      <div className="project-stage">
      <OverlayPanel
        prefs={prefs}
        stormLines={stormLines.map((line) => line.id)}
        visible={visible}
        onChange={updatePrefs}
        aligning={aligning}
        onAlign={() => setAligning((value) => !value)}
        onNudge={(east, north) => {
          if (!alignment) return;
          updatePrefs({ ...prefs, alignment: shiftAlignment(alignment, east, north) });
        }}
        onRotate={(delta) => {
          if (!alignment) return;
          updatePrefs({ ...prefs, alignment: { ...alignment, rotation: alignment.rotation + delta } });
        }}
        onScale={(factor) => {
          if (!alignment) return;
          updatePrefs({ ...prefs, alignment: { ...alignment, metresPerUnit: alignment.metresPerUnit * factor } });
        }}
        onReset={() => updatePrefs({ ...prefs, alignment: null })}
      />
      {mode === '2d' && showSatellite && alignment ? (
        <SatellitePlan
          structures={framed}
          pipes={survey.pipes}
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
          onStructure={(id) => setPick({ kind: 'pit', id })}
          onPipe={(id) => setPick({ kind: 'pipe', id })}
          onPin={setOpenPhoto}
          onArea={(id) => {
            window.location.hash = `#/logs/diary/${id}`;
          }}
          onNudge={(east, north) => updatePrefs({ ...prefs, alignment: shiftAlignment(alignment, east, north) })}
        />
      ) : null}
      {mode === '2d' && !showSatellite ? (
        <SiteMap
          structures={framed}
          pipes={survey.pipes}
          visible={visible}
          areas={areas}
          pins={pins}
          activeIds={active}
          activeBox={null}
          sheets={prefs.sheets}
          opacity={prefs.opacity}
          mode="browse"
          onStructure={(id) => setPick({ kind: 'pit', id })}
          onPipe={(id) => setPick({ kind: 'pipe', id })}
          onArea={(id) => {
            window.location.hash = `#/logs/diary/${id}`;
          }}
          onPin={setOpenPhoto}
        />
      ) : null}
      </div>
      {mode === '3d' ? (
        <SiteView3D
          structures={framed}
          pipes={survey.pipes}
          visible={visible}
          layerKey={`${JSON.stringify(prefs.groups)}|${JSON.stringify(prefs.lines)}`}
          activeIds={active}
          onPipe={(id) => setPick({ kind: 'pipe', id })}
        />
      ) : null}
      {visible('earthworks') ? <EarthworksLegend /> : null}
      {visible('catchments') ? (
        <p className="fine">Catchments {survey.catchments.join(', ')} are on OPW-C-411 and C-412. Boundaries are not set out here.</p>
      ) : null}
      {selectedPit ? <StructureCard row={selectedPit} logs={logsForStructure(logs, selectedPit.id)} /> : null}
      {selectedPipe ? <PipeCard pipe={selectedPipe} byId={byId} logs={logsForLine(logs, selectedPipe.line)} /> : null}
      {visible('photos') && !showSatellite ? <p className="fine">Photo locations sit on the satellite view.</p> : null}
      {photoId ? <PhotoSpot id={photoId} /> : null}
      {openPhoto ? <OpenedPhoto id={openPhoto} onClose={() => setOpenPhoto(null)} /> : null}
      <section className="stack">
        <h2>Overall plan</h2>
        <p className="fine">
          {progressPercent(progress)}% of the stormwater lines. {survey.projectNumber}.
        </p>
        {progress.map((line) => (
          <button key={line.id} type="button" className="list-link" onClick={() => setPick({ kind: 'pipe', id: survey.pipes.find((pipe) => pipe.line === line.id)?.id ?? line.id })}>
            <strong>
              {line.name}
              {!line.covered ? <span className="pill due"> No sheet</span> : null}
              <span className={line.status ? 'pill ok' : 'pill'}> {statusLabel(line.status)}</span>
            </strong>
            <span className="fine">
              {line.structures} structures · {formatMetres(line.length || null)}
            </span>
          </button>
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
    </div>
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
      <h2>{row.id}</h2>
      <p>
        {row.type || 'Structure'}
        {row.size ? ` ${row.size}` : ''} · {row.line}
        {row.verified ? '' : ' · check this figure'}
      </p>
      <p className="fine">
        E {row.e ?? '—'} · N {row.n ?? '—'}
        <br />
        Surface {row.surface ?? '—'} · Invert {row.invert ?? '—'}
      </p>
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
        Invert {from?.invert ?? '—'} to {to?.invert ?? '—'} · depth {from?.surface != null && from.invert != null ? (from.surface - from.invert).toFixed(2) : '—'} m
      </p>
      {logs.map((record) => (
        <a key={record.id} href={`#/logs/diary/${record.id}`}>
          {record.date}
          {record.notes ? ` · ${record.notes}` : ''}
        </a>
      ))}
    </article>
  );
}

function EarthworksLegend() {
  return (
    <section className="card stack" aria-label="Earthworks legend">
      <h2>
        {EARTHWORKS_SHEET.number} · rev {EARTHWORKS_SHEET.revision}
      </h2>
      <p className="fine">Updated {EARTHWORKS_SHEET.updated}. Depth bands follow the sheet. A blank figure was not read.</p>
      <div className="legend">
        {EARTHWORKS_BANDS.map((band) => (
          <span key={band.id} className="legend-row">
            <i style={{ background: band.color }} />
            {band.label}
          </span>
        ))}
      </div>
      <div className="stack">
        {EARTHWORKS_QUANTITIES.map((row) => (
          <p key={row.label}>
            <strong>{row.label}: </strong>
            {row.value || '—'}
          </p>
        ))}
      </div>
      {EARTHWORKS_NOTES.map((note) => (
        <p key={note} className="fine">
          {note}
        </p>
      ))}
    </section>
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
        {photo.placeLabel}
      </p>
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
      <button type="button" className="btn" onClick={onClose}>
        Close
      </button>
      <PhotoView id={photo?.displayId || state.photoMeta[id]?.stampedId || id} large />
      {photo ? (
        <p className="gallery-cap">
          <strong>{photo.entryLabel}</strong>
          <span>{photo.area}</span>
          <span>{photo.stampWhen}</span>
          <span>{photo.placeLabel}</span>
        </p>
      ) : null}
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
  visible,
  onChange,
  aligning,
  onAlign,
  onNudge,
  onRotate,
  onScale,
  onReset,
}: {
  prefs: MapPrefs;
  stormLines: string[];
  visible: (id: string) => boolean;
  onChange: (next: MapPrefs) => void;
  aligning: boolean;
  onAlign: () => void;
  onNudge: (east: number, north: number) => void;
  onRotate: (delta: number) => void;
  onScale: (factor: number) => void;
  onReset: () => void;
}) {
  function toggleGroup(id: string) {
    onChange({ ...prefs, groups: { ...prefs.groups, [id]: !visible(id) } });
  }
  function toggleLine(id: string) {
    onChange({ ...prefs, lines: { ...prefs.lines, [id]: visible(id) ? false : true } });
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
        <button type="button" className={`btn small ${prefs.satellite ? 'primary' : ''}`} aria-pressed={prefs.satellite} onClick={() => onChange({ ...prefs, satellite: !prefs.satellite })}>
          Satellite
        </button>
      </div>
      <div className="layer-bar">
        {OVERLAY_GROUPS.map((group) => (
          <button key={group.id} type="button" className={`btn small ${visible(group.id) ? 'primary' : ''}`} aria-pressed={visible(group.id)} onClick={() => toggleGroup(group.id)}>
            {group.label}
          </button>
        ))}
      </div>
      <details className="tuck" open>
        <summary>Pipe lines</summary>
        <div className="layer-bar">
          {stormLines.map((id) => (
            <button key={id} type="button" className={`btn small ${visible(id) ? 'primary' : ''}`} aria-pressed={visible(id)} onClick={() => toggleLine(id)}>
              {id}
            </button>
          ))}
        </div>
      </details>
      <details className="tuck" open>
        <summary>Drawing sheets</summary>
        <div className="layer-bar">
          {PLAN_SHEETS.map((sheet) => (
            <button key={sheet.id} type="button" className={`btn small ${prefs.sheets[sheet.id] ? 'primary' : ''}`} aria-pressed={Boolean(prefs.sheets[sheet.id])} onClick={() => toggleSheet(sheet.id)}>
              {sheet.label}
            </button>
          ))}
        </div>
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
      {prefs.satellite ? (
        <div className="stack">
          <button type="button" className={`btn ${aligning ? 'primary' : ''}`} onClick={onAlign}>
            {aligning ? 'Done aligning' : 'Align to satellite'}
          </button>
          {aligning ? (
            <div className="stack">
              <p className="fine">Drag the plan, or nudge it. {IMAGERY_NAME}. Saved on this phone.</p>
              <div className="layer-bar">
                <button type="button" className="btn small" onClick={() => onNudge(0, 8)}>North</button>
                <button type="button" className="btn small" onClick={() => onNudge(0, -8)}>South</button>
                <button type="button" className="btn small" onClick={() => onNudge(-8, 0)}>West</button>
                <button type="button" className="btn small" onClick={() => onNudge(8, 0)}>East</button>
                <button type="button" className="btn small" onClick={() => onRotate(-5)}>Rotate</button>
                <button type="button" className="btn small" onClick={() => onScale(1.05)}>Larger</button>
                <button type="button" className="btn small" onClick={() => onScale(0.95)}>Smaller</button>
                <button type="button" className="btn small" onClick={onReset}>Reset</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
