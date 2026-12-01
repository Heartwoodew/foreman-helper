import { useId, type ReactNode } from 'react';

export function TextField({
  label,
  unit,
  value,
  onChange,
  placeholder,
  hint,
  inputMode = 'decimal',
}: {
  label: string;
  unit?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  inputMode?: 'decimal' | 'text' | 'numeric';
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {unit ? <span className="unit">{unit}</span> : null}
      </label>
      <input
        id={id}
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Formula({ lines }: { lines: readonly string[] }) {
  return (
    <div className="card">
      <h2>Formula</h2>
      <ol className="formula">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
    </div>
  );
}

export function Results({
  rows,
  warnings,
}: {
  rows: { label: string; value: string; tone?: 'pass' | 'fail' }[];
  warnings?: string[];
}) {
  return (
    <section className="results" aria-live="polite">
      {rows.map((row) => (
        <div key={row.label} className={row.tone ? `result-row ${row.tone}` : 'result-row'}>
          <span>{row.label}</span>
          <strong>{row.value}</strong>
        </div>
      ))}
      {warnings && warnings.length > 0 ? (
        <ul className="warnings">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function Icon({ name }: { name: 'home' | 'guide' | 'calcs' | 'logs' | 'more' }) {
  const paths: Record<typeof name, ReactNode> = {
    home: <path fill="currentColor" d="M12 3.2 3 11h2v9h5v-6h4v6h5v-9h2L12 3.2z" />,
    guide: <path fill="currentColor" d="M5 3h10.5L19 6.5V21H5V3zm2 2v14h10V8h-3V5H7zm2 6h6v2H9v-2zm0 4h6v2H9v-2z" />,
    calcs: <path fill="currentColor" d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm1 4v3h8V6H8zm0 5v2h2v-2H8zm3.5 0v2h2v-2h-2zM15 11v2h2v-2h-2zM8 15v2h2v-2H8zm3.5 0v2h2v-2h-2zM15 15v2h2v-2h-2z" />,
    logs: <path fill="currentColor" d="M6 2h9l5 5v15H6V2zm2 2v16h10V9h-4V4H8zm1 6h8v2H9v-2zm0 4h8v2H9v-2z" />,
    more: <path fill="currentColor" d="M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h16v2H4v-2z" />,
  };
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
