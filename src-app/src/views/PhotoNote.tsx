import { useState } from 'react';
import { chipText, matchBook, placeForPhoto } from '../lib/photolocate.ts';
import { PHOTO_NOTE_LIMIT, cleanPhotoNote, noteHadPrice } from '../lib/photonote.ts';
import { useAppState } from '../state-context.tsx';

/** Add, edit or delete the note stored on a photo that is tagged to a pit or a line. */
export function PhotoNoteEditor({ photoId, readOnly = false }: { photoId: string; readOnly?: boolean }) {
  const { state, update } = useAppState();
  const meta = state.photoMeta[photoId];
  const saved = cleanPhotoNote(meta?.note ?? '');
  const [draft, setDraft] = useState(saved);
  const [seen, setSeen] = useState(saved);
  const [stripped, setStripped] = useState(false);
  if (seen !== saved) {
    setSeen(saved);
    setDraft(saved);
  }
  const book = matchBook();
  const place = meta ? placeForPhoto(meta, book.structures, book.pipes) : { match: null, alternatives: [] };
  const tagged = Boolean(place.match);
  if (!tagged && !saved) return null;

  function commit(value: string) {
    const next = cleanPhotoNote(value);
    setDraft(next);
    setStripped(noteHadPrice(value));
    update((prev) => {
      const current = prev.photoMeta[photoId];
      if (!current) return prev;
      const photo = { ...current };
      if (next) photo.note = next;
      else delete photo.note;
      return { ...prev, photoMeta: { ...prev.photoMeta, [photoId]: photo } };
    });
  }

  if (readOnly) {
    if (!saved) return null;
    const tag = place.match ? chipText(place.match) : '';
    return <p className="fine photo-note-read">{tag ? `${tag} — ${saved}` : saved}</p>;
  }

  if (!tagged) {
    return (
      <div className="photo-note">
        <p className="fine">{saved}</p>
        <button type="button" className="btn small" onClick={() => commit('')}>
          Delete note
        </button>
      </div>
    );
  }

  return (
    <div className="photo-note">
      <label className="field">
        <span>Photo note</span>
        <input
          value={draft}
          maxLength={PHOTO_NOTE_LIMIT}
          placeholder="Short note. Prices are left out."
          aria-label="Photo note"
          onChange={(event) => {
            const raw = event.target.value;
            setStripped(noteHadPrice(raw));
            setDraft(cleanPhotoNote(raw));
          }}
          onBlur={() => {
            if (cleanPhotoNote(draft) !== saved) commit(draft);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit(draft);
            }
          }}
        />
      </label>
      {saved ? (
        <button type="button" className="btn small" onClick={() => commit('')}>
          Delete note
        </button>
      ) : null}
      {stripped ? <p className="fine">Prices are left out of photo notes.</p> : null}
    </div>
  );
}
