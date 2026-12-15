import type { SetStateAction } from 'react';
import { AuDate } from '../components/ui.tsx';
import type { FormChange, FormGuard, FormKind } from '../lib/formfill.ts';
import { carryNote, clearCarriedDiary, rosterKey } from '../lib/dayroll.ts';
import type { LogId, LogRecord, PhotoMeta } from '../lib/state.ts';
import { DayRoll } from './DayRoll.tsx';
import { DiaryFold } from './DiaryFold.tsx';
import { DiaryTools } from './DiaryTools.tsx';
import { DayGallery } from './Gallery.tsx';

export function DiarySheet({
  draft,
  setDraft,
  focus,
  onTrack,
  guard,
  filled,
  reading,
  message,
  warn,
  review,
  onUndo,
  onDismiss,
  onRead,
  logs,
  photoMeta,
}: {
  draft: LogRecord;
  setDraft: (action: SetStateAction<LogRecord>, when?: 'text' | 'now' | 'keep') => void;
  focus: 'photo' | 'work' | null;
  onTrack: (id: string) => void;
  guard: FormGuard;
  filled: ReadonlySet<string>;
  reading: string;
  message: string;
  warn: boolean;
  review: { kind: FormKind; changes: FormChange[] } | null;
  onUndo: () => void;
  onDismiss: () => void;
  onRead: (kind: FormKind, file: Blob) => Promise<void>;
  logs: Partial<Record<LogId, LogRecord[]>>;
  photoMeta: Record<string, PhotoMeta>;
}) {
  function field(key: string, label: string, placeholder?: string) {
    return (
      <label className="field">
        <span>{label}</span>
        <input
          aria-label={label}
          className={filled.has(`field:${key}`) ? 'filled' : undefined}
          placeholder={placeholder}
          value={draft.fields[key] ?? ''}
          onChange={(event) => {
            const value = event.target.value;
            guard.fields.add(key);
            setDraft((prev) => ({ ...prev, fields: { ...prev.fields, [key]: value } }), 'text');
          }}
        />
      </label>
    );
  }

  const notesOpen = Boolean(draft.notes.trim() || draft.fields.delays?.trim() || draft.fields.visitors?.trim());
  const formName = review?.kind === 'costing' ? 'costing diary' : 'prestart';

  return (
    <div className="diary-sheet">
      {draft.carriedFrom ? (
        <div className="callout" role="status">
          <p>{carryNote(draft.carriedFrom)}</p>
          <button type="button" className="btn small" onClick={() => setDraft(clearCarriedDiary(draft), 'now')}>
            Clear
          </button>
        </div>
      ) : null}
      <div className="diary-when">
        <label className="field">
          <span>Date</span>
          <AuDate
            id="diary-date"
            label="Date"
            value={draft.date}
            onChange={(value) => {
              guard.date = true;
              setDraft((prev) => ({ ...prev, date: value || prev.date }));
            }}
          />
        </label>
        {field('start', 'Start', '07:00')}
        {field('finish', 'Finish', '15:30')}
        {field('weather', 'Weather', 'Fine, 28°')}
      </div>
      {reading ? <p className="fine" role="status">{reading}</p> : null}
      {message ? <p className={warn ? 'callout warn' : 'callout'}>{message}</p> : null}
      {review ? (
        <div className="form-review" role="status">
          <p>
            <strong>Filled from the {formName}</strong>
          </p>
          <ul>
            {review.changes.map((change) => (
              <li key={`${change.id}-${change.label}`}>{change.label}</li>
            ))}
          </ul>
          <div className="row">
            <button type="button" className="btn small" onClick={onUndo}>
              Undo
            </button>
            <button type="button" className="btn small" onClick={onDismiss}>
              Keep
            </button>
          </div>
        </div>
      ) : null}
      <div id="diary-photo-anchor" className="diary-photo-anchor" />
      <DiaryTools draft={draft} setDraft={setDraft} focus={focus} onTrack={onTrack} part="forms" onRead={onRead} />
      <DayRoll
        draft={draft}
        setDraft={setDraft}
        projectId={draft.projectId}
        filled={filled}
        onGuardPerson={(row, removed) => {
          guard.attendanceIds.add(row.id);
          if (removed) guard.removedKeys.add(rosterKey(row.kind, row.name));
        }}
        onGuardDeliveries={() => {
          guard.deliveries = true;
        }}
      />
      {field('chainage', 'Work and area', 'Line 1A, ch 40–80')}
      <DiaryFold title="Hazards" startOpen={Boolean(draft.fields.hazards?.trim())}>
        <textarea
          aria-label="Hazards"
          className={filled.has('field:hazards') ? 'filled' : undefined}
          value={draft.fields.hazards ?? ''}
          onChange={(event) => {
            const value = event.target.value;
            guard.fields.add('hazards');
            setDraft((prev) => ({ ...prev, fields: { ...prev.fields, hazards: value } }), 'text');
          }}
        />
      </DiaryFold>
      <DiaryFold title="Notes" startOpen={notesOpen}>
        <label className="field">
          <span>Notes</span>
          <textarea
            aria-label="Notes"
            className={filled.has('notes') ? 'filled' : undefined}
            value={draft.notes}
            onChange={(event) => {
              const value = event.target.value;
              guard.notes = true;
              setDraft((prev) => ({ ...prev, notes: value }), 'text');
            }}
          />
        </label>
        <label className="field">
          <span>Delays</span>
          <textarea
            aria-label="Delays"
            className={filled.has('field:delays') ? 'filled' : undefined}
            value={draft.fields.delays ?? ''}
            onChange={(event) => {
              const value = event.target.value;
              guard.fields.add('delays');
              setDraft((prev) => ({ ...prev, fields: { ...prev.fields, delays: value } }), 'text');
            }}
          />
        </label>
        {field('visitors', 'Visitors')}
      </DiaryFold>
      <DiaryTools draft={draft} setDraft={setDraft} focus={focus} onTrack={onTrack} part="rest" />
      <DayGallery date={draft.date} logs={logs} photoMeta={photoMeta} projectId={draft.projectId} />
    </div>
  );
}
