import { useState, type ChangeEvent, type ReactNode } from 'react';
import { EmptyArt } from '../components/ui.tsx';
import { photoRollStartsOpen, readPhotoRollOpen, writePhotoRollOpen } from '../lib/photoroll.ts';
import { PhotoView } from './PhotoView.tsx';

export function PhotoRoll({
  title,
  ids,
  busy,
  storageKey,
  onAdd,
  onOpen,
  onRemove,
  displayId,
  readOnly = false,
  plain = false,
  prominent = false,
  addLabel = 'Add photo',
  id,
  annotate,
}: {
  title: string;
  ids: string[];
  busy?: boolean;
  storageKey: string;
  onAdd?: (files: File[]) => void;
  onOpen?: (id: string) => void;
  onRemove?: (id: string) => void;
  displayId: (id: string) => string;
  readOnly?: boolean;
  plain?: boolean;
  /** Full-width add control, with thumbnails always shown. Used on the diary page. */
  prominent?: boolean;
  addLabel?: string;
  id?: string;
  annotate?: (id: string) => ReactNode;
}) {
  const [open, setOpen] = useState(() => prominent || photoRollStartsOpen(ids.length, readOnly ? true : readPhotoRollOpen(storageKey)));
  const inputId = `photo-${storageKey}`;
  const shown = prominent || open;
  function toggle() {
    const next = !open;
    setOpen(next);
    if (!readOnly) writePhotoRollOpen(storageKey, next);
  }
  function takeFiles(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) onAdd?.(files);
  }
  return (
    <section id={id} className={plain ? 'photo-roll plain' : 'photo-roll card'}>
      {prominent ? (
        readOnly || !onAdd ? null : (
          <label className="btn primary block diary-add-photos" htmlFor={inputId}>
            {busy ? 'Saving…' : addLabel}
          </label>
        )
      ) : (
        <div className="photo-roll-head">
          <button type="button" className="photo-roll-toggle" aria-expanded={open} onClick={toggle}>
            <span>{title}</span>
            <span className={ids.length === 0 ? 'pill due' : 'pill ok'}>{ids.length === 0 ? '0' : ids.length}</span>
          </button>
          {readOnly || !onAdd ? null : (
            <label className="btn small photo-add" htmlFor={inputId}>
              {busy ? 'Saving…' : addLabel}
            </label>
          )}
        </div>
      )}
      {readOnly || !onAdd ? null : <input id={inputId} className="sr" type="file" accept="image/*" multiple onChange={takeFiles} />}
      {shown ? (
        ids.length === 0 ? (
          plain ? null : <EmptyArt kind="photos" caption="No photos yet." />
        ) : (
          annotate ? (
            <div className="photo-rows">
              {ids.map((id) => (
                <PhotoRow key={id} id={id} shown={displayId(id)} onOpen={onOpen} onRemove={readOnly ? undefined : onRemove} note={annotate(id)} />
              ))}
            </div>
          ) : (
            <div className="photo-grid">
              {ids.map((id) => (
                <PhotoCell key={id} id={id} shown={displayId(id)} onOpen={onOpen} onRemove={readOnly ? undefined : onRemove} />
              ))}
            </div>
          )
        )
      ) : null}
    </section>
  );
}

function PhotoRow({
  id,
  shown,
  onOpen,
  onRemove,
  note,
}: {
  id: string;
  shown: string;
  onOpen?: (id: string) => void;
  onRemove?: (id: string) => void;
  note: ReactNode;
}) {
  const [refresh, setRefresh] = useState(0);
  const [missing, setMissing] = useState(false);
  return (
    <figure className="photo-row">
      <button type="button" className="photo-open" aria-label={missing ? 'Photo not on this phone' : 'Open photo'} onClick={() => { if (!missing) onOpen?.(id); }}>
        <PhotoView id={shown} fallbackId={shown === id ? undefined : id} refresh={refresh} onMissingChange={setMissing} />
      </button>
      <div className="photo-row-note">
        {missing ? (
          <button type="button" className="photo-retry" onClick={() => setRefresh((value) => value + 1)}>
            Retry
          </button>
        ) : null}
        {note}
      </div>
      {onRemove ? (
        <button
          type="button"
          className="photo-x"
          aria-label="Remove photo"
          onClick={() => {
            if (window.confirm('Remove this photo?')) onRemove(id);
          }}
        >
          ×
        </button>
      ) : null}
    </figure>
  );
}

function PhotoCell({
  id,
  shown,
  onOpen,
  onRemove,
}: {
  id: string;
  shown: string;
  onOpen?: (id: string) => void;
  onRemove?: (id: string) => void;
}) {
  const [refresh, setRefresh] = useState(0);
  const [missing, setMissing] = useState(false);
  return (
    <figure className="photo-cell">
      <button type="button" className="photo-open" aria-label={missing ? 'Photo not on this phone' : 'Open photo'} onClick={() => { if (!missing) onOpen?.(id); }}>
        <PhotoView id={shown} fallbackId={shown === id ? undefined : id} refresh={refresh} onMissingChange={setMissing} />
      </button>
      {missing ? (
        <button type="button" className="photo-retry" onClick={() => setRefresh((value) => value + 1)}>
          Retry
        </button>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          className="photo-x"
          aria-label="Remove photo"
          onClick={() => {
            if (window.confirm('Remove this photo?')) onRemove(id);
          }}
        >
          ×
        </button>
      ) : null}
    </figure>
  );
}
