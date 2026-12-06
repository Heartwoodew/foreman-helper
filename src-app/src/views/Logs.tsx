import { useEffect, useRef, useState } from 'react';
import { LOGS, logById, type LogConfig } from '../content/logs.ts';
import { toCsv } from '../lib/csv.ts';
import { brisbaneIso, brisbaneLong } from '../lib/dates.ts';
import { downloadText } from '../lib/download.ts';
import { deletePhoto, getPhoto, savePhoto } from '../lib/storage.ts';
import type { LogRecord } from '../lib/state.ts';
import { shrinkImage } from '../lib/photos.ts';
import { projectFileSlug, projectLabel } from '../lib/projects.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { ProjectSwitch } from './Projects.tsx';

function blankRecord(projectId: string): LogRecord {
  return { id: crypto.randomUUID(), date: brisbaneIso(), notes: '', photoIds: [], ticks: {}, fields: {}, projectId };
}

function forProject(records: LogRecord[], projectId: string): LogRecord[] {
  return records.filter((record) => record.projectId === projectId);
}

export function Logs({ logId, print }: { logId: string | null; print: boolean }) {
  const config = logId ? logById(logId) : undefined;
  if (!config) return <LogIndex />;
  if (print) return <PrintLog config={config} />;
  return <LogBook config={config} />;
}

function LogIndex() {
  return (
    <div className="stack">
      <div>
        <p className="kicker">Records</p>
        <h1>Daily logs</h1>
        <p>Tick them off, date them, add a note and a photo. Entries stay on this phone, under the project selected here. Export or print covers that project only.</p>
      </div>
      <ProjectSwitch />
      {LOGS.map((log) => (
        <a key={log.id} className="list-link" href={`#/logs/${log.id}`}>
          <strong>{log.title}</strong>
          <span className="fine">{log.blurb}</span>
        </a>
      ))}
    </div>
  );
}

function LogBook({ config }: { config: LogConfig }) {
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

  function save(record: LogRecord, removedPhotoIds: string[]) {
    update((prev) => {
      const list = prev.logs[config.id];
      const next = list.some((item) => item.id === record.id) ? list.map((item) => (item.id === record.id ? record : item)) : [record, ...list];
      return { ...prev, logs: { ...prev.logs, [config.id]: next } };
    });
    for (const id of removedPhotoIds) void deletePhoto(id);
    setEditing(null);
    setMessage('Saved on this phone.');
  }

  function remove(record: LogRecord) {
    update((prev) => ({
      ...prev,
      logs: { ...prev.logs, [config.id]: prev.logs[config.id].filter((item) => item.id !== record.id) },
    }));
    for (const id of record.photoIds) void deletePhoto(id);
    setEditing(null);
  }

  if (editing) {
    return (
      <Editor
        config={config}
        initial={editing.record}
        fresh={editing.fresh}
        projectName={projectLabel(state.projects.find((item) => item.id === editing.record.projectId) ?? project)}
        onCancel={() => setEditing(null)}
        onSave={save}
        onDelete={() => remove(editing.record)}
      />
    );
  }

  return (
    <div className="stack">
      <a className="back" href="#/logs">All logs</a>
      <div>
        <p className="kicker">Log</p>
        <h1>{config.title}</h1>
        <p>{config.blurb}</p>
      </div>
      <ProjectSwitch />
      {message ? <p className="callout">{message}</p> : null}
      <div className="row">
        <button type="button" className="btn primary" onClick={() => setEditing({ record: blankRecord(project.id), fresh: true })}>
          Add entry
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => downloadText(exportName(config, projectLabel(project)), recordsToCsv(config, records), 'text/csv;charset=utf-8')}
        >
          Export CSV
        </button>
        {typeof navigator.share === 'function' ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const title = `${config.title} · ${projectLabel(project)}`;
              void navigator.share({ title, text: recordsToCsv(config, records) }).catch((error: unknown) => {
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
      {visible.map((record) => (
        <button key={record.id} type="button" className="list-link" onClick={() => setEditing({ record, fresh: false })}>
          <strong>{record.date}</strong>
          <span>{config.summary(record)}</span>
          {record.notes ? <span className="fine">{record.notes}</span> : null}
        </button>
      ))}
    </div>
  );
}

function Editor({
  config,
  initial,
  fresh,
  projectName,
  onCancel,
  onSave,
  onDelete,
}: {
  config: LogConfig;
  initial: LogRecord;
  fresh: boolean;
  projectName: string;
  onCancel: () => void;
  onSave: (record: LogRecord, removedPhotoIds: string[]) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const [photoNote, setPhotoNote] = useState('');
  const [busy, setBusy] = useState(false);
  const sessionAdded = useRef<string[]>([]);

  async function addPhotos(list: FileList | null) {
    if (!list || list.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const ids: string[] = [];
      for (const file of list) {
        const blob = await shrinkImage(file);
        const id = crypto.randomUUID();
        const note = await savePhoto(id, blob);
        if (note) setPhotoNote(note);
        sessionAdded.current.push(id);
        ids.push(id);
      }
      setDraft((prev) => ({ ...prev, photoIds: [...prev.photoIds, ...ids] }));
    } catch {
      setError('That photo could not be saved. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  }

  function removePhoto(id: string) {
    setDraft((prev) => ({ ...prev, photoIds: prev.photoIds.filter((photoId) => photoId !== id) }));
  }

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.date) {
          setError('A date is required.');
          return;
        }
        const removed = [
          ...initial.photoIds.filter((id) => !draft.photoIds.includes(id)),
          ...sessionAdded.current.filter((id) => !draft.photoIds.includes(id)),
        ];
        onSave(draft, removed);
      }}
    >
      <button
        type="button"
        className="back"
        onClick={() => {
          const keep = new Set(initial.photoIds);
          for (const id of sessionAdded.current) {
            if (!keep.has(id)) void deletePhoto(id);
          }
          onCancel();
        }}
      >
        Back to the list
      </button>
      <p className="kicker">{projectName}</p>
      <h1>{fresh ? `New ${config.title.toLowerCase()}` : config.title}</h1>
      <div className="field">
        <label htmlFor="entry-date">Date</label>
        <input id="entry-date" type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} required />
      </div>
      {config.ticks.length > 0 ? (
        <fieldset className="stack">
          <legend>Checklist</legend>
          {config.ticks.map((item) => (
            <label key={item.id} className="check">
              <input
                type="checkbox"
                checked={Boolean(draft.ticks[item.id])}
                onChange={(event) => setDraft({ ...draft, ticks: { ...draft.ticks, [item.id]: event.target.checked } })}
              />
              <span>{item.text}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {config.fields.map((field) => (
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
              onChange={(event) => setDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })}
            />
          ) : field.kind === 'select' ? (
            <select
              id={field.key}
              value={draft.fields[field.key] ?? ''}
              onChange={(event) => setDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })}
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
              onChange={(event) => setDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })}
            />
          )}
        </div>
      ))}
      <div className="field">
        <label htmlFor="entry-notes">Notes</label>
        <textarea id="entry-notes" value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="entry-photos">Photos</label>
        <input id="entry-photos" type="file" accept="image/*" multiple onChange={(event) => void addPhotos(event.target.files)} />
      </div>
      <div className="thumbs">
        {draft.photoIds.map((id) => (
          <figure key={id}>
            <PhotoView id={id} />
            <button type="button" className="btn small" onClick={() => removePhoto(id)}>
              Remove
            </button>
          </figure>
        ))}
      </div>
      {photoNote ? <p className="hint">{photoNote}</p> : null}
      {error ? <p className="callout warn">{error}</p> : null}
      <button type="submit" className="btn primary block" disabled={busy}>
        {busy ? 'Saving photo…' : 'Save entry'}
      </button>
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
  );
}

export function PhotoView({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    void getPhoto(id).then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  if (!url) return <span className="thumb" />;
  return <img className="thumb" src={url} alt="Site photo" />;
}

function exportName(config: LogConfig, label: string): string {
  return `${config.id}-${projectFileSlug(label)}-${brisbaneIso()}.csv`;
}

function recordsToCsv(config: LogConfig, records: LogRecord[]): string {
  const headers = ['Date', ...config.fields.map((field) => field.label), ...config.ticks.map((tick) => tick.text), 'Notes', 'Photo count'];
  const rows = records.map((record) => [
    record.date,
    ...config.fields.map((field) => record.fields[field.key] ?? ''),
    ...config.ticks.map((tick) => (record.ticks[tick.id] ? 'yes' : 'no')),
    record.notes,
    record.photoIds.length,
  ]);
  return toCsv(headers, rows);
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
      {records.map((record) => (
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
          <div className="thumbs">
            {record.photoIds.map((id) => (
              <PhotoView key={id} id={id} />
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}

function labelFor(field: LogConfig['fields'][number], value: string): string {
  return field.options?.find((option) => option.value === value)?.label ?? value;
}
