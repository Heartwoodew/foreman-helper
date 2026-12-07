import { useMemo, useState } from 'react';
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
import { projectLabel } from '../lib/projects.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { PhotoView } from './PhotoView.tsx';
import { LayerBar, SiteMap } from './SiteMap.tsx';
import { SiteView3D } from './SiteView3D.tsx';
import { SurveyEditor } from './SurveyTable.tsx';

export function ProjectHome({ panel }: { panel: 'map' | 'levels' }) {
  const { state } = useAppState();
  const { project, select } = useCurrentProject();
  if (panel === 'levels') return <LevelsLink />;
  return <Folder projectId={project.id} select={select} stateLogs={state.logs.diary} edits={state.surveyEdits} />;
}

function Folder({
  projectId,
  select,
  stateLogs,
  edits,
}: {
  projectId: string;
  select: (id: string) => void;
  stateLogs: LogRecord[];
  edits: ReturnType<typeof useAppState>['state']['surveyEdits'];
}) {
  const { state } = useAppState();
  const project = state.projects.find((item) => item.id === projectId) ?? state.projects[0];
  const survey = useMemo(() => applySurvey(edits), [edits]);
  const logs = stateLogs
    .filter((record) => record.projectId === project.id)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const progress = useMemo(() => lineProgress(survey, logs), [survey, logs]);
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [pick, setPick] = useState<{ kind: 'pit' | 'pipe'; id: string } | null>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const visible = (id: string) => !off[id];
  const byId = new Map(survey.structures.map((row) => [row.id, row]));
  const latest = logs.find((record) => record.work?.box);
  const areas = logs
    .filter((record) => record.work?.box)
    .map((record) => ({ id: record.id, box: record.work!.box!, latest: record.id === latest?.id }));
  const pins = logs.flatMap((record) =>
    (record.pins ?? [])
      .filter((pin) => pin.e != null && pin.n != null)
      .map((pin) => ({ id: pin.photoId, e: pin.e as number, n: pin.n as number, photoId: pin.photoId })),
  );
  const active = pick ? [pick.id] : [];
  const layers = [
    ...survey.lines,
    { id: 'site', name: 'Roads' },
  ];

  function toggle(id: string) {
    setOff((prev) => ({ ...prev, [id]: !prev[id] }));
  }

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
      <div className="seg" role="group" aria-label="Map style">
        <button type="button" aria-checked={mode === '2d'} onClick={() => setMode('2d')}>
          2D
        </button>
        <button type="button" aria-checked={mode === '3d'} onClick={() => setMode('3d')}>
          3D
        </button>
      </div>
      <LayerBar
        lines={layers}
        visible={visible}
        onToggle={toggle}
        onAll={(on) => setOff(on ? {} : Object.fromEntries(layers.map((line) => [line.id, true])))}
      />
      {mode === '2d' ? (
        <SiteMap
          structures={survey.structures}
          pipes={survey.pipes}
          visible={visible}
          areas={areas}
          pins={pins}
          activeIds={active}
          activeBox={null}
          mode="browse"
          onStructure={(id) => setPick({ kind: 'pit', id })}
          onPipe={(id) => setPick({ kind: 'pipe', id })}
          onArea={(id) => {
            window.location.hash = `#/logs/diary/${id}`;
          }}
          onPin={setPhotoId}
        />
      ) : (
        <SiteView3D
          structures={survey.structures}
          pipes={survey.pipes}
          visible={visible}
          layerKey={Object.keys(off).filter((id) => off[id]).sort().join('|')}
          activeIds={active}
          onPipe={(id) => setPick({ kind: 'pipe', id })}
        />
      )}
      {visible('catchments') ? (
        <p className="fine">Catchments {survey.catchments.join(', ')} are on OPW-C-411 and C-412. Boundaries are not set out here.</p>
      ) : null}
      {selectedPit ? <StructureCard row={selectedPit} logs={logsForStructure(logs, selectedPit.id)} /> : null}
      {selectedPipe ? <PipeCard pipe={selectedPipe} byId={byId} logs={logsForLine(logs, selectedPipe.line)} /> : null}
      {photoId ? (
        <div className="lightbox" role="dialog" aria-label="Photo">
          <button type="button" className="btn" onClick={() => setPhotoId(null)}>
            Close
          </button>
          <PhotoView id={photoId} />
        </div>
      ) : null}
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

function LevelsLink() {
  return <SurveyEditor />;
}
