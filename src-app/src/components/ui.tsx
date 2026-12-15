import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { formatAuDate, parseAuDate } from '../lib/dates.ts';
import { bindSheet } from '../lib/sheet-history.ts';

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

const base = import.meta.env.BASE_URL;

export function Icon({ name }: { name: 'home' | 'diary' | 'map' | 'work' | 'photos' | 'more' }) {
  if (name !== 'more') {
    return <img className="nav-icon" src={`${base}ui/icons/${name}-96.png`} alt="" width={28} height={28} />;
  }
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="currentColor" d="M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h16v2H4v-2z" />
    </svg>
  );
}

export function AuDate({
  id,
  label,
  value,
  onChange,
}: {
  id?: string;
  label?: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  const [text, setText] = useState(() => formatAuDate(value));
  useEffect(() => {
    setText(formatAuDate(value));
  }, [value]);
  return (
    <input
      id={id}
      inputMode="numeric"
      autoComplete="off"
      placeholder="DD/MM/YYYY"
      aria-label={label}
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        if (next.trim() === '') {
          onChange('');
          return;
        }
        const iso = parseAuDate(next);
        if (iso) onChange(iso);
      }}
    />
  );
}

export function ModalFrame({
  onClose,
  label,
  labelledBy,
  className = '',
  children,
}: {
  onClose: () => void;
  label?: string;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const unbind = bindSheet(() => {
      closeRef.current();
    });
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') requestClose();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unbind();
    };
  }, []);

  function requestClose() {
    if (history.state && typeof history.state === 'object' && 'ffhSheet' in history.state) history.back();
    else closeRef.current();
  }

  return createPortal(
    <div className="modal-back" role="presentation" onClick={requestClose}>
      <div
        className={`modal ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={label ? 'sheet-title' : labelledBy}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-bar">
          <button type="button" className="back-arrow" data-back aria-label="Back" onClick={requestClose}>
            ←
          </button>
          <h2 id="sheet-title">{label || 'Sheet'}</h2>
          <button type="button" className="btn" data-close onClick={requestClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function EmptyArt({ kind, caption }: { kind: 'photos' | 'work' | 'deliveries'; caption: string }) {
  const file = kind === 'photos' ? 'no-photos' : kind === 'work' ? 'no-work-marked' : 'no-deliveries';
  return (
    <figure className="empty-art">
      <img src={`${base}ui/empty/${file}.png`} alt="" />
      <figcaption className="fine">{caption}</figcaption>
    </figure>
  );
}
