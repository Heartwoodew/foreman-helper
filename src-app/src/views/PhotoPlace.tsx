import { useState } from 'react';
import { chipText, featureRefOf, fixSourceLabel, placeForPhoto, type PhotoMatch } from '../lib/photolocate.ts';
import type { PhotoFix, PhotoMeta } from '../lib/state.ts';
import type { PipeRow, StructureRow } from '../lib/survey.ts';

export function PhotoPlace({
  meta,
  structures,
  pipes,
  onChange,
}: {
  meta: PhotoMeta | undefined;
  structures: StructureRow[];
  pipes: PipeRow[];
  onChange: (fix: PhotoFix) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!meta?.fix) return null;
  const place = placeForPhoto(meta, structures, pipes);
  const match = place.match;
  if (!match && place.alternatives.length === 0) return null;
  const label = match ? chipText(match) : 'Tag pit or line';
  const source = fixSourceLabel(meta);
  function choose(next: PhotoMatch) {
    onChange({ ...meta!.fix!, choice: 'confirmed', confirmed: featureRefOf(next) });
    setOpen(false);
  }
  function clear() {
    onChange({ ...meta!.fix!, choice: 'cleared', confirmed: undefined });
    setOpen(false);
  }
  return (
    <div className="place">
      <button type="button" className={`place-chip${meta.fix.choice === 'confirmed' ? ' on' : ''}`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {label}
      </button>
      {open ? (
        <div className="place-menu">
          {match && meta.fix.choice !== 'confirmed' ? (
            <button type="button" className="btn small primary" onClick={() => choose(match)}>
              Confirm
            </button>
          ) : null}
          {meta.fix.choice === 'confirmed' ? <span className="pill ok">Confirmed</span> : null}
          {place.alternatives.map((item) => (
            <button key={chipText(item)} type="button" className="btn small" onClick={() => choose(item)}>
              {chipText(item)}
            </button>
          ))}
          {meta.fix.choice !== 'cleared' ? (
            <button type="button" className="btn small" onClick={clear}>
              Clear
            </button>
          ) : null}
          {source ? (
            <p className="fine place-note">
              {source}
              {match ? ` · ${match.confidence}` : ''}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
