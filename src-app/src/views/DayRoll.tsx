import { useMemo, useState } from 'react';
import { EmptyArt } from '../components/ui.tsx';
import { initialDeliveries, rosterKey, withAttendanceFields } from '../lib/dayroll.ts';
import type { DayAttendance, DeliveryLine, LogRecord } from '../lib/state.ts';
import { useAppState } from '../state-context.tsx';

export function DayRoll({
  draft,
  setDraft,
  projectId,
}: {
  draft: LogRecord;
  setDraft: (record: LogRecord) => void;
  projectId: string;
}) {
  const { state, update } = useAppState();
  const project = state.projects.find((item) => item.id === projectId) ?? state.projects[0];
  const attendance = draft.attendance ?? [];
  const deliveries = useMemo(() => initialDeliveries(draft), [draft]);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<DayAttendance['kind']>('crew');

  function commit(next: LogRecord) {
    setDraft(withAttendanceFields({ ...next, deliveryLines: next.deliveryLines ?? deliveries }));
  }

  function patchAttendance(rows: DayAttendance[]) {
    commit({ ...draft, attendance: rows, deliveryLines: draft.deliveryLines ?? deliveries });
  }

  function patchDeliveries(rows: DeliveryLine[]) {
    commit({ ...draft, deliveryLines: rows, attendance: draft.attendance });
  }

  function remember(entry: { id: string; name: string; kind: DayAttendance['kind'] }) {
    const key = rosterKey(entry.kind, entry.name);
    update((prev) => ({
      ...prev,
      projects: prev.projects.map((item) =>
        item.id !== project.id
          ? item
          : {
              ...item,
              roster: [...(item.roster ?? []).filter((row) => row.id !== entry.id), entry],
              rosterExcluded: (item.rosterExcluded ?? []).filter((itemKey) => itemKey.toLowerCase() !== key),
            },
      ),
    }));
  }

  function addPerson() {
    const clean = name.trim();
    if (!clean) return;
    const id = crypto.randomUUID();
    remember({ id, name: clean, kind });
    const rows = attendance.some((row) => rosterKey(row.kind, row.name) === rosterKey(kind, clean))
      ? attendance.map((row) => (rosterKey(row.kind, row.name) === rosterKey(kind, clean) ? { ...row, onSite: true } : row))
      : [...attendance, { id, name: clean, kind, onSite: true, hours: '', notes: '' }];
    patchAttendance(rows);
    setName('');
  }

  function dropFromRoster(row: DayAttendance) {
    const key = rosterKey(row.kind, row.name);
    update((prev) => ({
      ...prev,
      projects: prev.projects.map((item) =>
        item.id !== project.id
          ? item
          : {
              ...item,
              roster: (item.roster ?? []).filter((entry) => rosterKey(entry.kind, entry.name) !== key),
              rosterExcluded: [...new Set([...(item.rosterExcluded ?? []), key])],
            },
      ),
    }));
    patchAttendance(attendance.filter((item) => item.id !== row.id));
  }

  const crew = attendance.filter((row) => row.kind === 'crew');
  const plant = attendance.filter((row) => row.kind === 'plant');

  return (
    <section className="stack">
      <div className="card stack">
        <h2>Crew and machines</h2>
        <p className="fine">Ticked names are on this day’s log and in the hours tally. Untick to leave someone out.</p>
        <RollList title="Crew" rows={crew} onChange={(row) => patchAttendance(attendance.map((item) => (item.id === row.id ? row : item)))} onDrop={dropFromRoster} />
        <RollList title="Machines" rows={plant} onChange={(row) => patchAttendance(attendance.map((item) => (item.id === row.id ? row : item)))} onDrop={dropFromRoster} />
        <div className="row">
          <input aria-label="New name" value={name} placeholder="Name" onChange={(event) => setName(event.target.value)} />
          <div className="seg" role="group" aria-label="Crew or machine">
            <button type="button" aria-checked={kind === 'crew'} onClick={() => setKind('crew')}>
              Crew
            </button>
            <button type="button" aria-checked={kind === 'plant'} onClick={() => setKind('plant')}>
              Machine
            </button>
          </div>
          <button type="button" className="btn small" onClick={addPerson}>
            Add
          </button>
        </div>
      </div>
      <div className="card stack">
        <h2>Deliveries</h2>
        {deliveries.length === 0 ? <EmptyArt kind="deliveries" caption="No deliveries on this log." /> : null}
        {deliveries.map((line) => (
          <div key={line.id} className="row">
            <input
              aria-label="Delivery"
              value={line.text}
              onChange={(event) => patchDeliveries(deliveries.map((item) => (item.id === line.id ? { ...item, text: event.target.value } : item)))}
            />
            <button type="button" className="btn small" onClick={() => patchDeliveries(deliveries.filter((item) => item.id !== line.id))}>
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn small photo-add"
          onClick={() => patchDeliveries([...deliveries, { id: crypto.randomUUID(), text: '' }])}
        >
          Add delivery
        </button>
      </div>
    </section>
  );
}

function RollList({
  title,
  rows,
  onChange,
  onDrop,
}: {
  title: string;
  rows: DayAttendance[];
  onChange: (row: DayAttendance) => void;
  onDrop: (row: DayAttendance) => void;
}) {
  if (rows.length === 0) return <p className="fine">No {title.toLowerCase()} on the roster yet.</p>;
  return (
    <div className="stack">
      <h3>{title}</h3>
      {rows.map((row) => (
        <div key={row.id} className={row.onSite ? 'day-row' : 'day-row off'}>
          <label className="check">
            <input type="checkbox" checked={row.onSite} onChange={(event) => onChange({ ...row, onSite: event.target.checked })} />
            <span>{row.name}</span>
          </label>
          <input aria-label={`${row.name} hours`} inputMode="decimal" placeholder="Hours" value={row.hours} onChange={(event) => onChange({ ...row, hours: event.target.value })} />
          <input aria-label={`${row.name} notes`} placeholder="Notes" value={row.notes} onChange={(event) => onChange({ ...row, notes: event.target.value })} />
          <button type="button" className="btn small" onClick={() => onDrop(row)}>
            Remove from roster
          </button>
        </div>
      ))}
    </div>
  );
}
