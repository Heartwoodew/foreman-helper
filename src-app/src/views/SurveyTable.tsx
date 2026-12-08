import { useState } from 'react';
import { applySurvey, surveyBook, type SurveyEdits } from '../lib/survey.ts';
import { useAppState } from '../state-context.tsx';

export function SurveyEditor() {
  const { state, update } = useAppState();
  const survey = applySurvey(state.surveyEdits);
  const [which, setWhich] = useState<'pits' | 'pipes'>('pits');
  const base = surveyBook();

  function edit(kind: 'structures' | 'pipes', id: string, key: string, value: string) {
    update((prev) => {
      const bag = prev.surveyEdits[kind];
      return {
        ...prev,
        surveyEdits: {
          ...prev.surveyEdits,
          [kind]: { ...bag, [id]: { ...bag[id], [key]: value } },
        },
      };
    });
  }

  return (
    <div className="stack">
      <a className="back" href="#/project">
        Project
      </a>
      <div>
        <p className="kicker">{base.projectNumber}</p>
        <h1>Levels</h1>
        <p>{base.note}</p>
      </div>
      <div className="seg" role="group" aria-label="Table">
        <button type="button" aria-checked={which === 'pits'} onClick={() => setWhich('pits')}>
          Pits
        </button>
        <button type="button" aria-checked={which === 'pipes'} onClick={() => setWhich('pipes')}>
          Pipes
        </button>
      </div>
      {which === 'pits'
        ? survey.structures.map((row) => (
            <article key={row.id} className="card stack">
              <h2>
                {row.id}
                {row.verified ? null : <span className="pill due"> Check</span>}
              </h2>
              <p className="fine">
                {row.line} · {row.source}
              </p>
              <Field label="Type" value={row.type} onChange={(value) => edit('structures', row.id, 'type', value)} />
              <Field label="Size" value={row.size} onChange={(value) => edit('structures', row.id, 'size', value)} />
              <Field label="Easting" value={text(row.e)} onChange={(value) => edit('structures', row.id, 'e', value)} />
              <Field label="Northing" value={text(row.n)} onChange={(value) => edit('structures', row.id, 'n', value)} />
              <Field label="Surface RL" value={text(row.surface)} onChange={(value) => edit('structures', row.id, 'surface', value)} />
              <Field label="Invert RL" value={text(row.invert)} onChange={(value) => edit('structures', row.id, 'invert', value)} />
            </article>
          ))
        : survey.pipes.map((row) => (
            <article key={row.id} className="card stack">
              <h2>
                {row.from} – {row.to}
                {row.verified ? null : <span className="pill due"> Check</span>}
              </h2>
              <p className="fine">Line {row.line}</p>
              <Field label="Diameter mm" value={text(row.diameter)} onChange={(value) => edit('pipes', row.id, 'diameter', value)} />
              <Field label="Material" value={row.material} onChange={(value) => edit('pipes', row.id, 'material', value)} />
              <Field label="Grade %" value={text(row.grade)} onChange={(value) => edit('pipes', row.id, 'grade', value)} />
              <Field label="Length m" value={text(row.length)} onChange={(value) => edit('pipes', row.id, 'length', value)} />
            </article>
          ))}
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = `lvl-${label.replace(/\s+/g, '-').toLowerCase()}-${value}`;
  return (
    <label className="field">
      <span>{label}</span>
      <input id={id} value={value} inputMode="decimal" onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function text(value: number | null): string {
  return value == null ? '' : String(value);
}

export type { SurveyEdits };
