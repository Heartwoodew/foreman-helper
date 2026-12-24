import { useEffect, useRef, useState, type SetStateAction } from 'react';
import { LOGS, logById, type LogConfig } from '../content/logs.ts';
import { captureSitePhoto } from '../lib/capture.ts';
import { brisbaneIso, brisbaneLong, formatLogDate } from '../lib/dates.ts';
import { downloadText } from '../lib/download.ts';
import { collectGallery, photosToCsv, storedIds } from '../lib/gallery.ts';
import { readDevicePosition } from '../lib/locate.ts';
import { recordsToCsv } from '../lib/logmail.ts';
import { deletePhoto, savePhoto } from '../lib/storage.ts';
import type { LogId, LogRecord, PhotoMeta } from '../lib/state.ts';
import { projectFileSlug, projectLabel } from '../lib/projects.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { hoursWithAttendance, predictAttendance, prefillNewDiary, previousDiary, settlePredictions, shouldPredict, suggestAttendance, withAttendanceFields } from '../lib/dayroll.ts';
import { applyFormExtract, emptyGuard, undoFormFill, type FormChange, type FormKind, type FormSnapshot, type RosterHit } from '../lib/formfill.ts';
import { formReadMessage, readFormPhoto } from '../lib/formread.ts';
import { DiarySheet } from './DiarySheet.tsx';
import { HeightCapture } from './HeightCapture.tsx';
import { DayGallery } from './Gallery.tsx';
import { LogEmailPanel } from './LogMail.tsx';
import { PhotoNoteEditor } from './PhotoNote.tsx';
import { AuDate } from '../components/ui.tsx';
import { LogExportPanel } from './LogExport.tsx';
import { PhotoRoll } from './PhotoRoll.tsx';
import { PhotoView } from './PhotoView.tsx';
import { ProjectSwitch } from './Projects.tsx';

export { PhotoView };

function blankRecord(projectId: string): LogRecord {
  return {
    id: crypto.randomUUID(),
    date: brisbaneIso(),
    notes: '',
    photoIds: [],
    prestartPhotoIds: [],
    costingPhotoIds: [],
    pins: [],
    work: { lineIds: [], structureIds: [], status: '', box: null },
    ticks: {},
    fields: {},
    projectId,
  };
}

function forProject(records: LogRecord[], projectId: string): LogRecord[] {
  return records.filter((record) => record.projectId === projectId);
}

export function Logs({
  logId,
  print,
  today,
  focus,
  entry,
}: {
  logId: string | null;
  print: boolean;
  today?: boolean;
  focus?: 'photo' | 'work' | null;
  entry?: string | null;
}) {
  const config = logId ? logById(logId) : undefined;
  if (!config) return <LogIndex />;
  if (print) return <PrintLog config={config} />;
  return <LogBook config={config} openToday={Boolean(today) && config.id === 'diary'} focus={focus ?? null} entry={entry ?? null} />;
}

function LogIndex() {
  return (
    <div className="stack log-index">
      <div className="page-intro">
        <p className="kicker">Records</p>
        <h1>Daily logs</h1>
        <p>Tick them off, date them, add a note and a photo. Entries stay on this phone, under the project selected here. Export, print and the log email cover that project only.</p>
      </div>
      <ProjectSwitch />
      <LogEmailPanel />
      <LogExportPanel />
      {LOGS.map((log) => (
        <a key={log.id} className="list-link" href={`#/logs/${log.id}`}>
          <strong>{log.title}</strong>
          <span className="fine">{log.blurb}</span>
        </a>
      ))}
    </div>
  );
}

function LogBook({
  config,
  openToday,
  focus,
  entry,
}: {
  config: LogConfig;
  openToday: boolean;
  focus: 'photo' | 'work' | null;
  entry: string | null;
}) {
  const { state, update } = useAppState();
  const { project } = useCurrentProject();
  const records = forProject(state.logs[config.id], project.id);
  const [editing, setEditing] = useState<{ record: LogRecord; fresh: boolean } | null>(null);
  const [filter, setFilter] = useState('');
  const [message, setMessage] = useState('');
  const needle = filter.trim().toLowerCase();
  const visible = records
    .filter((record) => !needle || JSON.stringify(record).toLowerCase().includes(needle))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  function writeRecord(record: LogRecord, removedPhotoIds: string[]) {
    const blobs = storedIds(state.photoMeta, removedPhotoIds);
    update((prev) => {
      const list = prev.logs[config.id];
      const next = list.some((item) => item.id === record.id) ? list.map((item) => (item.id === record.id ? record : item)) : [record, ...list];
      const photoMeta = { ...prev.photoMeta };
      for (const id of removedPhotoIds) delete photoMeta[id];
      const hours = config.id === 'diary' ? hoursWithAttendance(prev.hours, record) : prev.hours;
      return { ...prev, logs: { ...prev.logs, [config.id]: next }, photoMeta, hours };
    });
    for (const id of blobs) void deletePhoto(id);
  }

  function save(record: LogRecord, removedPhotoIds: string[]) {
    writeRecord(record, removedPhotoIds);
    setEditing(null);
    setMessage('Saved on this phone.');
    const third = window.location.hash.split('/')[3];
    if (third && third !== 'print') window.location.hash = `#/logs/${config.id}`;
  }

  function remove(record: LogRecord) {
    const ids = [...record.photoIds, ...(record.prestartPhotoIds ?? []), ...(record.costingPhotoIds ?? [])];
    const blobs = storedIds(state.photoMeta, ids);
    update((prev) => {
      const photoMeta = { ...prev.photoMeta };
      for (const id of ids) delete photoMeta[id];
      return {
        ...prev,
        photoMeta,
        logs: { ...prev.logs, [config.id]: prev.logs[config.id].filter((item) => item.id !== record.id) },
      };
    });
    for (const id of blobs) void deletePhoto(id);
    setEditing(null);
    if (window.location.hash.endsWith('/today')) window.location.hash = `#/logs/${config.id}`;
  }

  if (openToday) {
    return <TodayEntry config={config} focus={focus} onSave={save} onPersist={writeRecord} onDelete={remove} />;
  }

  const opened = entry ? records.find((record) => record.id === entry) : undefined;
  if (opened && !editing) {
    return (
      <Editor
        config={config}
        initial={opened}
        fresh={false}
        focus={focus}
        projectName={projectLabel(project)}
        onCancel={() => {
          window.location.hash = `#/logs/${config.id}`;
        }}
        onSave={save}
        onPersist={config.id === 'diary' ? writeRecord : undefined}
        onDelete={() => remove(opened)}
      />
    );
  }

  if (editing) {
    return (
      <Editor
        config={config}
        initial={editing.record}
        fresh={editing.fresh}
        focus={focus}
        projectName={projectLabel(state.projects.find((item) => item.id === editing.record.projectId) ?? project)}
        onCancel={() => setEditing(null)}
        onSave={save}
        onPersist={config.id === 'diary' ? writeRecord : undefined}
        onDelete={() => remove(editing.record)}
      />
    );
  }

  return (
    <div className="stack">
      <a className="back" href="#/logs">All logs</a>
      <div className="page-intro">
        <p className="kicker">Log</p>
        <h1>{config.title}</h1>
        <p>{config.blurb}</p>
      </div>
      <ProjectSwitch />
      {message ? <p className="callout">{message}</p> : null}
      <div className="row">
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            const fresh = blankRecord(project.id);
            const record = config.id === 'diary' ? prefillNewDiary(fresh, forProject(state.logs.diary, project.id)) : fresh;
            setEditing({ record, fresh: true });
          }}
        >
          Add entry
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            downloadText(exportName(config, projectLabel(project)), recordsToCsv(config, records), 'text/csv;charset=utf-8');
            const photos = photosForLog(config.id, records, state.logs, state.photoMeta, project.id);
            if (photos.length > 0) downloadText(exportName(config, projectLabel(project)).replace(/\.csv$/, '-photos.csv'), photosToCsv(photos), 'text/csv;charset=utf-8');
          }}
        >
          Export CSV
        </button>
        {typeof navigator.share === 'function' ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const title = `${config.title} · ${projectLabel(project)}`;
              const photos = photosForLog(config.id, records, state.logs, state.photoMeta, project.id);
              const text = photos.length > 0 ? `${recordsToCsv(config, records)}\n${photosToCsv(photos)}` : recordsToCsv(config, records);
              void navigator.share({ title, text }).catch((error: unknown) => {
                if (error instanceof DOMException && error.name === 'AbortError') return;
                setMessage('Sharing did not finish. Export the CSV instead.');
              });
            }}
          >
            Share
          </button>
        ) : null}
        <a className="btn" href={`#/logs/${config.id}/print`}>
          Print view
        </a>
      </div>
      {config.id === 'diary' ? <LogEmailPanel /> : null}
      {config.id === 'diary' ? <LogExportPanel /> : null}
      <div className="field">
        <label htmlFor="log-filter">Filter</label>
        <input id="log-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Date, lot, pH, name" />
      </div>
      {visible.length === 0 ? (
        <p className="card">
          {needle
            ? `Nothing on ${projectLabel(project)} matches that filter.`
            : `Nothing on ${projectLabel(project)} yet. Add the first entry before you leave the work front, or switch project.`}
        </p>
      ) : null}
      <div className="log-entries">
      {config.id === 'diary'
        ? [...new Set(visible.map((record) => record.date))].map((date) => (
            <section key={date} className="stack">
              <DayGallery date={date} logs={state.logs} photoMeta={state.photoMeta} projectId={project.id} />
              {visible
                .filter((record) => record.date === date)
                .map((record) => (
                  <LogRow key={record.id} config={config} record={record} onOpen={() => setEditing({ record, fresh: false })} />
                ))}
            </section>
          ))
        : visible.map((record) => (
        <button key={record.id} type="button" className="list-link" onClick={() => setEditing({ record, fresh: false })}>
          <strong>{record.date}</strong>
          <span>{config.summary(record)}</span>
          {config.id === 'diary' ? (
            <span className="row">
              <span className={(record.prestartPhotoIds?.length ?? 0) > 0 ? 'pill ok' : 'pill due'}>
                {(record.prestartPhotoIds?.length ?? 0) > 0 ? '✓ Prestart' : 'Prestart missing'}
              </span>
              <span className={(record.costingPhotoIds?.length ?? 0) > 0 ? 'pill ok' : 'pill due'}>
                {(record.costingPhotoIds?.length ?? 0) > 0 ? '✓ Costing' : 'Costing missing'}
              </span>
            </span>
          ) : null}
          {record.notes ? <span className="fine">{record.notes}</span> : null}
        </button>
      ))}
      </div>
    </div>
  );
}

function LogRow({ config, record, onOpen }: { config: LogConfig; record: LogRecord; onOpen: () => void }) {
  return (
    <button type="button" className="list-link" onClick={onOpen}>
      <strong>{formatLogDate(record.date)}</strong>
      <span>{config.summary(record)}</span>
      <span className="row">
        <span className={(record.prestartPhotoIds?.length ?? 0) > 0 ? 'pill ok' : 'pill due'}>
          {(record.prestartPhotoIds?.length ?? 0) > 0 ? '✓ Prestart' : 'Prestart missing'}
        </span>
        <span className={(record.costingPhotoIds?.length ?? 0) > 0 ? 'pill ok' : 'pill due'}>
          {(record.costingPhotoIds?.length ?? 0) > 0 ? '✓ Costing' : 'Costing missing'}
        </span>
      </span>
      {record.notes ? <span className="fine">{record.notes}</span> : null}
    </button>
  );
}

function Editor({
  config,
  initial,
  fresh,
  focus,
  projectName,
  onCancel,
  onSave,
  onPersist,
  onDelete,
}: {
  config: LogConfig;
  initial: LogRecord;
  fresh: boolean;
  focus: 'photo' | 'work' | null;
  projectName: string;
  onCancel: () => void;
  onSave: (record: LogRecord, removedPhotoIds: string[]) => void;
  onPersist?: (record: LogRecord, removedPhotoIds: string[]) => void;
  onDelete: () => void;
}) {
  const { state, update } = useAppState();
  const autosave = Boolean(onPersist);
  const [draft, setDraft] = useState(initial);
  const draftRef = useRef(initial);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>(navigator.onLine ? 'saved' : 'offline');
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [photoNote, setPhotoNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const guard = useRef(emptyGuard());
  const [reading, setReading] = useState('');
  const readingLock = useRef(false);
  const [review, setReview] = useState<{ kind: FormKind; changes: FormChange[]; previous: FormSnapshot } | null>(null);
  const sessionAdded = useRef<string[]>([]);
  const persistRef = useRef(onPersist);
  persistRef.current = onPersist;

  useEffect(() => {
    if (!autosave || config.id !== 'diary') return;
    window.dispatchEvent(new CustomEvent('ffh-saved', { detail: saveState }));
    return () => {
      window.dispatchEvent(new CustomEvent('ffh-saved', { detail: '' }));
    };
  }, [autosave, config.id, saveState]);

  function removedPhotos(record: LogRecord): string[] {
    const kept = new Set([...record.photoIds, ...(record.prestartPhotoIds ?? []), ...(record.costingPhotoIds ?? [])]);
    return [
      ...initial.photoIds.filter((id) => !kept.has(id)),
      ...(initial.prestartPhotoIds ?? []).filter((id) => !kept.has(id)),
      ...(initial.costingPhotoIds ?? []).filter((id) => !kept.has(id)),
      ...sessionAdded.current.filter((id) => !kept.has(id)),
    ];
  }

  function flush(record: LogRecord = draftRef.current, settle = true) {
    if (!persistRef.current) return;
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const settled = settle ? settlePredictions(record) : record;
    if (settled !== record) {
      draftRef.current = settled;
      setDraft(settled);
    }
    persistRef.current(settled, removedPhotos(settled));
    setSaveState(navigator.onLine ? 'saved' : 'offline');
  }

  function updateDraft(action: SetStateAction<LogRecord>, when: 'text' | 'now' | 'keep' = 'now') {
    const next = typeof action === 'function' ? action(draftRef.current) : action;
    draftRef.current = next;
    setDraft(next);
    if (!persistRef.current) return;
    setSaveState('saving');
    if (when === 'text') {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => flush(draftRef.current), 500);
      return;
    }
    flush(next, when !== 'keep');
  }

  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    if (!autosave) return;
    const hide = () => {
      if (document.visibilityState === 'hidden') flushRef.current();
    };
    const leave = () => flushRef.current();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    const onLine = () => setSaveState((current) => (current === 'saving' ? current : 'saved'));
    const offLine = () => setSaveState((current) => (current === 'saving' ? current : 'offline'));
    window.addEventListener('online', onLine);
    window.addEventListener('offline', offLine);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('online', onLine);
      window.removeEventListener('offline', offLine);
      flushRef.current();
    };
  }, [autosave]);

  async function addPhotos(list: FileList | File[] | null) {
    if (!list || list.length === 0) return;
    setBusy(true);
    setError('');
    let asked = false;
    let fix: ReturnType<typeof readDevicePosition> | null = null;
    try {
      const ids: string[] = [];
      const saved: Record<string, PhotoMeta> = {};
      const area = draft.fields.location || draft.fields.lot || draft.fields.pipeId || draft.fields.chainage || '';
      for (const file of list) {
        const shot = await captureSitePhoto(
          file,
          {
            projectId: draft.projectId,
            projectName: state.projects.find((item) => item.id === draft.projectId)?.name || projectName,
            logId: config.id,
            entryId: draft.id,
            entryLabel: `${config.title} · ${config.summary(draft)}`,
            kind: 'work',
            area,
          },
          () => {
            if (!asked) {
              asked = true;
              setHint('Field Helper can add this phone’s location to the stamp. You can say no.');
            }
            fix ??= readDevicePosition();
            return fix;
          },
        );
        const note = await savePhoto(shot.id, shot.original);
        await savePhoto(shot.meta.stampedId, shot.stamped);
        if (note) setPhotoNote(note);
        sessionAdded.current.push(shot.id);
        ids.push(shot.id);
        saved[shot.id] = shot.meta;
      }
      update((prev) => ({ ...prev, photoMeta: { ...prev.photoMeta, ...saved } }));
      updateDraft((prev) => ({ ...prev, photoIds: [...prev.photoIds, ...ids] }));
      if (asked) setHint('');
    } catch {
      setError('That photo could not be saved. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  }

  function removePhoto(id: string) {
    updateDraft((prev) => ({ ...prev, photoIds: prev.photoIds.filter((photoId) => photoId !== id) }));
  }

  async function readForm(kind: FormKind, file: Blob) {
    if (readingLock.current) return;
    readingLock.current = true;
    setReading('Reading form…');
    setError('');
    setHint('');
    try {
      const extract = await readFormPhoto(kind, file);
      const project = state.projects.find((item) => item.id === draftRef.current.projectId);
      const names: RosterHit[] = [
        ...state.crew.map((member) => ({ id: member.id, name: member.name, kind: 'crew' as const })),
        ...(project?.roster ?? []),
      ];
      const fill = applyFormExtract(draftRef.current, extract, names, guard.current, { fromPrestart: kind === 'prestart' });
      if (fill.changes.length === 0) {
        setHint('Nothing new to fill. Fields you already wrote were left as they are.');
        return;
      }
      updateDraft(fill.record, kind === 'prestart' ? 'keep' : 'now');
      setReview({ kind, changes: fill.changes, previous: fill.previous });
      if (kind === 'prestart' && fill.changes.some((change) => change.id.startsWith('person:'))) {
        setHint('Crew and machines from the prestart are tagged. Check them and remove any that do not belong.');
      }
    } catch (error) {
      setError(formReadMessage(error));
    } finally {
      readingLock.current = false;
      setReading('');
    }
  }

  return (
    <>
    <form
      className={config.id === 'diary' ? `stack diary-page${focus === 'work' ? ' work-focus' : ''}` : 'stack'}
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.date) {
          setError('A date is required.');
          return;
        }
        if (autosave) {
          flush();
          return;
        }
        onSave(draftRef.current, removedPhotos(draftRef.current));
      }}
    >
      <button
        type="button"
        className="back diary-legacy-back"
        onClick={() => {
          if (autosave) {
            flush();
            onCancel();
            return;
          }
          const keep = new Set([...initial.photoIds, ...(initial.prestartPhotoIds ?? []), ...(initial.costingPhotoIds ?? [])]);
          const dropped = sessionAdded.current.filter((id) => !keep.has(id));
          const blobs = storedIds(state.photoMeta, dropped);
          update((prev) => {
            const photoMeta = { ...prev.photoMeta };
            for (const id of dropped) delete photoMeta[id];
            return { ...prev, photoMeta };
          });
          for (const id of blobs) void deletePhoto(id);
          onCancel();
        }}
      >
        Back to the list
      </button>
      <div className="row">
        <div>
          <p className="kicker">{projectName}</p>
          <h1>{fresh ? `New ${config.title.toLowerCase()}` : config.title}</h1>
        </div>
        {autosave ? <p className="save-flag" role="status">{saveState === 'saving' ? 'Saving…' : saveState === 'offline' ? 'Offline, saved on device' : 'Saved'}</p> : null}
      </div>
      {config.id === 'diary' ? (
        <DiarySheet
          draft={draft}
          setDraft={updateDraft}
          focus={focus}
          onTrack={(id) => sessionAdded.current.push(id)}
          guard={guard.current}
          filled={new Set(review?.changes.map((change) => change.id) ?? [])}
          reading={reading}
          message={error || hint}
          warn={Boolean(error)}
          review={review}
          onUndo={() => {
            if (!review) return;
            updateDraft(undoFormFill(draftRef.current, review.previous));
            setReview(null);
          }}
          onDismiss={() => setReview(null)}
          onRead={readForm}
          logs={withDraft(state.logs, config.id, draft)}
          photoMeta={state.photoMeta}
        />
      ) : (
        <div className="field">
          <label htmlFor="entry-date">Date</label>
          <AuDate id="entry-date" label="Date" value={draft.date} onChange={(iso) => iso && updateDraft({ ...draft, date: iso })} />
        </div>
      )}
      {config.id === 'diary' ? <HeightCapture record={draft} onChange={(next) => updateDraft(next)} /> : null}
      {config.id !== 'diary' && config.ticks.length > 0 ? (
        <fieldset className="stack">
          <legend>Checklist</legend>
          {config.ticks.map((item) => (
            <label key={item.id} className="check">
              <input
                type="checkbox"
                checked={Boolean(draft.ticks[item.id])}
                onChange={(event) => updateDraft({ ...draft, ticks: { ...draft.ticks, [item.id]: event.target.checked } })}
              />
              <span>{item.text}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {config.id === 'diary' ? null : config.fields.map((field) => (
        <div className="field" key={field.key}>
          <label htmlFor={field.key}>
            {field.label}
            {field.unit ? <span className="unit">{field.unit}</span> : null}
          </label>
          {field.kind === 'textarea' ? (
            <textarea
              id={field.key}
              value={draft.fields[field.key] ?? ''}
              placeholder={field.placeholder}
              onChange={(event) => updateDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } }, 'text')}
            />
          ) : field.kind === 'select' ? (
            <select
              id={field.key}
              value={draft.fields[field.key] ?? ''}
              onChange={(event) => updateDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })}
            >
              {field.options?.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={field.key}
              value={draft.fields[field.key] ?? ''}
              placeholder={field.placeholder}
              onChange={(event) => updateDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } }, 'text')}
            />
          )}
        </div>
      ))}
      {config.id === 'diary' ? null : (
        <details className="tuck" open>
          <summary>Notes</summary>
          <div className="field">
            <label htmlFor="entry-notes">Notes</label>
            <textarea id="entry-notes" value={draft.notes} onChange={(event) => updateDraft({ ...draft, notes: event.target.value }, 'text')} />
          </div>
        </details>
      )}
      {config.id === 'diary' ? null : (
        <>
          <PhotoRoll
            title="Photos"
            storageKey={`${config.id}-photos`}
            ids={draft.photoIds}
            busy={busy}
            onAdd={(list) => void addPhotos(list)}
            onOpen={setPhotoId}
            onRemove={removePhoto}
            displayId={(id) => state.photoMeta[id]?.stampedId || id}
            annotate={(id) => <PhotoNoteEditor photoId={id} />}
          />
          {photoId ? (
            <div className="lightbox" role="dialog" aria-label="Photo">
              <div className="sheet-bar">
                <button type="button" className="back-arrow" data-back aria-label="Back" onClick={() => setPhotoId(null)}>←</button>
                <button type="button" className="btn" data-close onClick={() => setPhotoId(null)}>Close</button>
              </div>
              <PhotoView id={state.photoMeta[photoId]?.stampedId || photoId} fallbackId={photoId} large />
            </div>
          ) : null}
        </>
      )}
      {config.id === 'diary' || !hint ? null : <p className="callout">{hint}</p>}
      {photoNote ? <p className="hint">{photoNote}</p> : null}
      {config.id === 'diary' || !error ? null : <p className="callout warn">{error}</p>}
      {autosave ? null : (
        <button type="submit" className="btn primary block" disabled={busy}>
          {busy ? 'Saving photo…' : 'Save entry'}
        </button>
      )}
      {!fresh ? (
        <button
          type="button"
          className="btn danger block"
          onClick={() => {
            if (window.confirm('Delete this entry and its photos from this phone?')) onDelete();
          }}
        >
          Delete entry
        </button>
      ) : null}
    </form>
    {config.id === 'diary' ? <LogExportPanel /> : null}
    </>
  );
}

function seedToday(
  record: LogRecord,
  diary: LogRecord[],
  crew: { id: string; name: string }[],
  project: { id: string; roster?: { id: string; name: string; kind: 'crew' | 'plant' }[]; rosterExcluded?: string[] },
  today: string,
): LogRecord {
  const history = forProject(diary, project.id);
  const predicted = predictAttendance(history, project.id, today);
  const attendance = predicted.length
    ? predicted
    : suggestAttendance({
        crew,
        roster: project.roster ?? [],
        excluded: project.rosterExcluded ?? [],
        previous: previousDiary(history, project.id, today),
      }).map((row) => ({ ...row, predicted: true as const }));
  return withAttendanceFields({ ...record, attendance });
}

function exportName(config: LogConfig, label: string): string {
  return `${config.id}-${projectFileSlug(label)}-${brisbaneIso()}.csv`;
}

function TodayEntry({
  config,
  focus,
  onSave,
  onPersist,
  onDelete,
}: {
  config: LogConfig;
  focus: 'photo' | 'work' | null;
  onSave: (record: LogRecord, removedPhotoIds: string[]) => void;
  onPersist: (record: LogRecord, removedPhotoIds: string[]) => void;
  onDelete: (record: LogRecord) => void;
}) {
  const { state, update } = useAppState();
  const { project } = useCurrentProject();
  const today = brisbaneIso();
  const existing = forProject(state.logs.diary, project.id).find((record) => record.date === today);
  const [created] = useState<LogRecord | null>(() => {
    if (existing) return null;
    const fresh: LogRecord = {
      id: `diary-${project.id}-${today}`,
      date: today,
      notes: '',
      photoIds: [],
      prestartPhotoIds: [],
      costingPhotoIds: [],
      pins: [],
      work: { lineIds: [], structureIds: [], status: '', box: null },
      ticks: {},
      fields: {},
      projectId: project.id,
      deliveryLines: [],
    };
    const history = forProject(state.logs.diary, project.id);
    const carried = prefillNewDiary(fresh, history);
    if (carried.carriedFrom) return carried;
    return shouldPredict(fresh, today) ? seedToday(fresh, state.logs.diary, state.crew, project, today) : fresh;
  });
  const record = existing && shouldPredict(existing, today) ? seedToday(existing, state.logs.diary, state.crew, project, today) : (existing ?? created);

  useEffect(() => {
    if (!created || existing) return;
    update((prev) => {
      const list = prev.logs.diary;
      if (list.some((item) => item.id === created.id || (item.projectId === project.id && item.date === today))) return prev;
      return { ...prev, logs: { ...prev.logs, diary: [created, ...list] } };
    });
  }, [created, existing, project.id, today, update]);

  if (!record) return null;

  return (
    <Editor
      key={record.id}
      config={config}
      initial={record}
      fresh={false}
      focus={focus}
      projectName={projectLabel(project)}
      onCancel={() => {
        window.location.hash = '#/logs/diary';
      }}
      onSave={onSave}
      onPersist={onPersist}
      onDelete={() => onDelete(record)}
    />
  );
}

function PrintLog({ config }: { config: LogConfig }) {
  const { state } = useAppState();
  const { project } = useCurrentProject();
  const label = projectLabel(project);
  const records = forProject(state.logs[config.id], project.id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <article className="stack">
      <div className="stack no-print">
        <ProjectSwitch />
        <div className="row">
          <a className="btn" href={`#/logs/${config.id}`}>
            Back
          </a>
          <button type="button" className="btn primary" onClick={() => window.print()}>
            Print or save as PDF
          </button>
        </div>
      </div>
      <header>
        <p className="kicker">Foreman Field Helper</p>
        <h1>{config.title}</h1>
        <p>
          {label}
          {project.number ? ` · ${project.number}` : ''} · {state.settings.name} · printed {brisbaneLong()} · {records.length}{' '}
          {records.length === 1 ? 'entry' : 'entries'} on this project. This pack was stored on the phone. It does not replace a signed ITP.
        </p>
      </header>
      {records.length === 0 ? <p>No entries.</p> : null}
      {config.id === 'diary'
        ? [...new Set(records.map((record) => record.date))].map((date) => (
            <section key={date} className="stack">
              <DayGallery date={date} logs={state.logs} photoMeta={state.photoMeta} projectId={project.id} />
              {records
                .filter((record) => record.date === date)
                .map((record) => (
                  <PrintEntry key={record.id} config={config} record={record} />
                ))}
            </section>
          ))
        : records.map((record) => (
        <section className="card" key={record.id}>
          <h2>{record.date}</h2>
          {config.fields.map((field) => (
            <p key={field.key}>
              <strong>{field.label}: </strong>
              {labelFor(field, record.fields[field.key] ?? '') || '—'}
              {field.unit ? ` ${field.unit}` : ''}
            </p>
          ))}
          {config.ticks.map((tick) => (
            <p key={tick.id}>
              {record.ticks[tick.id] ? '☑' : '☐'} {tick.text}
            </p>
          ))}
          {record.notes ? (
            <p>
              <strong>Notes: </strong>
              {record.notes}
            </p>
          ) : null}
          <PhotoRoll title="Photos" storageKey={`print-${record.id}`} ids={record.photoIds} displayId={(id) => state.photoMeta[id]?.stampedId || id} readOnly annotate={(id) => <PhotoNoteEditor photoId={id} readOnly />} />
        </section>
      ))}
    </article>
  );
}

function PrintEntry({ config, record }: { config: LogConfig; record: LogRecord }) {
  return (
    <section className="card">
      <h2>{formatLogDate(record.date)}</h2>
      {config.fields.map((field) => (
        <p key={field.key}>
          <strong>{field.label}: </strong>
          {labelFor(field, record.fields[field.key] ?? '') || '—'}
          {field.unit ? ` ${field.unit}` : ''}
        </p>
      ))}
      {config.ticks.map((tick) => (
        <p key={tick.id}>
          {record.ticks[tick.id] ? '☑' : '☐'} {tick.text}
        </p>
      ))}
      {record.notes ? (
        <p>
          <strong>Notes: </strong>
          {record.notes}
        </p>
      ) : null}
    </section>
  );
}

function withDraft(logs: Partial<Record<LogId, LogRecord[]>>, logId: LogId, draft: LogRecord): Partial<Record<LogId, LogRecord[]>> {
  const list = logs[logId] ?? [];
  const next = list.some((item) => item.id === draft.id) ? list.map((item) => (item.id === draft.id ? draft : item)) : [draft, ...list];
  return { ...logs, [logId]: next };
}

function photosForLog(logId: LogId, records: LogRecord[], logs: Partial<Record<LogId, LogRecord[]>>, photoMeta: Record<string, PhotoMeta>, projectId: string) {
  const all = collectGallery(logs, photoMeta, projectId);
  if (logId !== 'diary') return all.filter((photo) => records.some((record) => record.id === photo.entryId));
  const dates = new Set(records.map((record) => record.date));
  return all.filter((photo) => dates.has(photo.date));
}

function labelFor(field: LogConfig['fields'][number], value: string): string {
  return field.options?.find((option) => option.value === value)?.label ?? value;
}
