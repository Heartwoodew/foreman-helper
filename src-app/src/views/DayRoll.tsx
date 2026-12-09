import { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyArt } from '../components/ui.tsx';
import { confirmAttendance, initialDeliveries, rosterKey, withAttendanceFields } from '../lib/dayroll.ts';
import type { DayAttendance, DeliveryLine, LogRecord } from '../lib/state.ts';
import { useAppState } from '../state-context.tsx';

export function DayRoll({
  draft,
  setDraft,
  projectId,
}: {
  draft: LogRecord;
  setDraft: (record: LogRecord, when?: 'text' | 'now') => void;
  projectId: string;
}) {
  const { state, update } = useAppState();
  const project = state.projects.find((item) => item.id === projectId) ?? state.projects[0];
  const attendance = draft.attendance ?? [];
  const deliveries = useMemo(() => initialDeliveries(draft), [draft]);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<DayAttendance['kind']>('crew');
  const predicted = attendance.some((row) => row.predicted);

  function commit(next: LogRecord, when: 'text' | 'now' = 'now') {
    setDraft(withAttendanceFields({ ...next, deliveryLines: next.deliveryLines ?? deliveries }), when);
  }

  function patchAttendance(rows: DayAttendance[], when: 'text' | 'now' = 'now') {
    commit({ ...draft, attendance: rows, deliveryLines: draft.deliveryLines ?? deliveries }, when);
  }

  function patchDeliveries(rows: DeliveryLine[], when: 'text' | 'now' = 'now') {
    commit({ ...draft, deliveryLines: rows, attendance: draft.attendance }, when);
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
      ? attendance.map((row) => (rosterKey(row.kind, row.name) === rosterKey(kind, clean) ? { ...row, onSite: true, predicted: undefined } : row))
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

  function changeRow(row: DayAttendance, when: 'text' | 'now') {
    const next = row.predicted ? { ...row, predicted: undefined } : row;
    patchAttendance(attendance.map((item) => (item.id === row.id ? next : item)), when);
  }

  const crew = attendance.filter((row) => row.kind === 'crew');
  const plant = attendance.filter((row) => row.kind === 'plant');

  return (
    <section className="stack">
      <div className="card stack roster-card">
        <div className="row">
          <h2>Crew and machines</h2>
          {predicted ? (
            <button type="button" className="btn small" onClick={() => patchAttendance(confirmAttendance(attendance))}>
              Confirm all
            </button>
          ) : null}
        </div>
        <p className="fine">Predicted names stay out of the hours until you confirm them or start the day.</p>
        <RollList title="Crew" rows={crew} onChange={changeRow} onDrop={dropFromRoster} />
        <RollList title="Machines" rows={plant} onChange={changeRow} onDrop={dropFromRoster} />
        <div className="row roster-add">
          <input aria-label="New name" value={name} placeholder="Add a name" onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addPerson(); } }} />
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
              onChange={(event) => patchDeliveries(deliveries.map((item) => (item.id === line.id ? { ...item, text: event.target.value } : item)), 'text')}
            />
            <button type="button" className="btn small" onClick={() => patchDeliveries(deliveries.filter((item) => item.id !== line.id))}>
              Remove
            </button>
          </div>
        ))}
        <button type="button" className="btn small photo-add" onClick={() => patchDeliveries([...deliveries, { id: crypto.randomUUID(), text: '' }])}>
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
  onChange: (row: DayAttendance, when: 'text' | 'now') => void;
  onDrop: (row: DayAttendance) => void;
}) {
  if (rows.length === 0) return <p className="fine">No {title.toLowerCase()} yet.</p>;
  return (
    <div className="roster-list">
      <h3>{title}</h3>
      {rows.map((row) => (
        <RosterRow key={row.id} row={row} onChange={onChange} onDrop={onDrop} />
      ))}
    </div>
  );
}

function RosterRow({
  row,
  onChange,
  onDrop,
}: {
  row: DayAttendance;
  onChange: (row: DayAttendance, when: 'text' | 'now') => void;
  onDrop: (row: DayAttendance) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(Boolean(row.notes.trim()));
  const [menu, setMenu] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    function close(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(false);
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);

  function startHold() {
    hold.current = setTimeout(() => setMenu(true), 450);
  }
  function endHold() {
    if (hold.current) clearTimeout(hold.current);
  }

  return (
    <div className={row.predicted ? 'day-row predicted' : row.onSite ? 'day-row' : 'day-row off'}>
      <label className="check roster-check">
        <input type="checkbox" checked={row.onSite} aria-label={`${row.name} on site`} onChange={(event) => onChange({ ...row, onSite: event.target.checked }, 'now')} />
        <span className="roster-name" onPointerDown={startHold} onPointerUp={endHold} onPointerLeave={endHold} onPointerCancel={endHold}>
          <span className="roster-label">{row.name}</span>
        </span>
        {row.predicted ? <span className="pill due roster-chip">Predicted</span> : null}
      </label>
      <input
        className="roster-hours"
        aria-label={`${row.name} hours`}
        inputMode="decimal"
        placeholder="h"
        value={row.hours}
        onChange={(event) => onChange({ ...row, hours: event.target.value }, 'text')}
      />
      <button type="button" className={noteOpen || row.notes.trim() ? 'roster-icon on' : 'roster-icon'} aria-expanded={noteOpen} aria-label={`${row.name} note`} onClick={() => setNoteOpen((open) => !open)}>
        <NoteIcon />
      </button>
      <div className="roster-menu" ref={menuRef}>
        <button type="button" className="roster-icon" aria-expanded={menu} aria-label={`Actions for ${row.name}`} onClick={() => setMenu((open) => !open)}>
          ···
        </button>
        {menu ? (
          <button
            type="button"
            className="roster-menu-item"
            onClick={() => {
              setMenu(false);
              onDrop(row);
            }}
          >
            Remove from roster
          </button>
        ) : null}
      </div>
      {noteOpen ? (
        <input
          className="roster-note"
          aria-label={`${row.name} notes`}
          placeholder="Note"
          value={row.notes}
          onChange={(event) => onChange({ ...row, notes: event.target.value }, 'text')}
        />
      ) : null}
    </div>
  );
}

function NoteIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill="currentColor" d="M6 3h9l5 5v13H6V3zm8 1.5V9h4.5L14 4.5zM8 12h8v1.6H8V12zm0 3.2h6v1.6H8v-1.6z" />
    </svg>
  );
}
