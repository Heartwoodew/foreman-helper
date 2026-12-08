import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { shrinkImage } from '../lib/photos.ts';
import { deletePhoto, savePhoto } from '../lib/storage.ts';
import {
  applySurvey,
  boxAround,
  emptyWork,
  structuresInBox,
  WORK_STATUSES,
  type LogWork,
  type PhotoPin,
  type WorkBox,
  type WorkStatus,
} from '../lib/survey.ts';
import type { LogRecord } from '../lib/state.ts';
import { useAppState } from '../state-context.tsx';
import { PhotoView } from './PhotoView.tsx';
import { SiteMap } from './SiteMap.tsx';

export function DiaryTools({
  draft,
  setDraft,
  focus,
  onTrack,
}: {
  draft: LogRecord;
  setDraft: Dispatch<SetStateAction<LogRecord>>;
  focus: 'photo' | 'work' | null;
  onTrack: (id: string) => void;
}) {
  const { state } = useAppState();
  const survey = applySurvey(state.surveyEdits);
  const work = draft.work ?? emptyWork();
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const id = focus === 'work' ? 'work-map' : focus === 'photo' ? 'log-photos' : '';
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, [focus]);

  function setWork(next: LogWork) {
    setDraft((prev) => ({ ...prev, work: next }));
  }

  function toggleStructure(id: string) {
    const row = survey.structures.find((item) => item.id === id);
    const has = work.structureIds.includes(id);
    const structureIds = has ? work.structureIds.filter((item) => item !== id) : [...work.structureIds, id];
    const lineIds = new Set(work.lineIds);
    if (row && !has) lineIds.add(row.line);
    const picked = survey.structures.filter((item) => structureIds.includes(item.id));
    setWork({ ...work, structureIds, lineIds: [...lineIds], box: boxAround(picked, 6) ?? work.box });
  }

  function togglePipe(id: string) {
    const pipe = survey.pipes.find((item) => item.id === id);
    if (!pipe) return;
    const lineIds = work.lineIds.includes(pipe.line) ? work.lineIds : [...work.lineIds, pipe.line];
    const structureIds = [...new Set([...work.structureIds, pipe.from, pipe.to])];
    const picked = survey.structures.filter((item) => structureIds.includes(item.id));
    setWork({ ...work, lineIds, structureIds, box: boxAround(picked, 6) ?? work.box });
  }

  function applyBox(box: WorkBox) {
    const inside = structuresInBox(survey.structures, box);
    setWork({
      ...work,
      box,
      structureIds: [...new Set([...work.structureIds, ...inside.map((row) => row.id)])],
      lineIds: [...new Set([...work.lineIds, ...inside.map((row) => row.line)])],
    });
  }

  async function addFiles(list: FileList | null, slot: 'site' | 'prestart' | 'costing') {
    if (!list || list.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const ids: string[] = [];
      const pins: PhotoPin[] = [];
      for (const file of list) {
        const blob = await shrinkImage(file);
        const id = crypto.randomUUID();
        await savePhoto(id, blob);
        onTrack(id);
        ids.push(id);
        if (slot === 'site') {
          const spot = work.box
            ? { e: work.box.e + work.box.w / 2, n: work.box.n + work.box.h / 2 }
            : undefined;
          if (spot) pins.push({ photoId: id, e: spot.e, n: spot.n, lineId: work.lineIds[0] });
          else setPlaceId(id);
        }
      }
      setDraft((prev) => {
        if (slot === 'prestart') return { ...prev, prestartPhotoIds: [...(prev.prestartPhotoIds ?? []), ...ids] };
        if (slot === 'costing') return { ...prev, costingPhotoIds: [...(prev.costingPhotoIds ?? []), ...ids] };
        return { ...prev, photoIds: [...prev.photoIds, ...ids], pins: [...(prev.pins ?? []), ...pins] };
      });
    } catch {
      setError('That photo could not be saved. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  }

  function drop(slot: 'site' | 'prestart' | 'costing', id: string) {
    setDraft((prev) => {
      if (slot === 'prestart') return { ...prev, prestartPhotoIds: (prev.prestartPhotoIds ?? []).filter((item) => item !== id) };
      if (slot === 'costing') return { ...prev, costingPhotoIds: (prev.costingPhotoIds ?? []).filter((item) => item !== id) };
      return {
        ...prev,
        photoIds: prev.photoIds.filter((item) => item !== id),
        pins: (prev.pins ?? []).filter((pin) => pin.photoId !== id),
      };
    });
    void deletePhoto(id);
  }

  return (
    <div className="stack">
      <section id="work-map" className="stack">
        <h2>Today’s work</h2>
        <p className="fine">Tap a pit or pipe, or draw a box. Then mark how far the line got.</p>
        <SiteMap
          structures={survey.structures}
          pipes={survey.pipes}
          visible={() => true}
          areas={[]}
          pins={(draft.pins ?? []).flatMap((pin) => (pin.e != null && pin.n != null ? [{ id: pin.photoId, e: pin.e, n: pin.n, photoId: pin.photoId }] : []))}
          activeIds={[...work.structureIds, ...work.lineIds]}
          activeBox={work.box}
          sheets={{}}
          opacity={0}
          mode={placeId ? 'place' : 'mark'}
          onStructure={toggleStructure}
          onPipe={togglePipe}
          onBox={applyBox}
          onPoint={(point) => {
            if (!placeId) return;
            setDraft((prev) => ({
              ...prev,
              pins: [...(prev.pins ?? []).filter((pin) => pin.photoId !== placeId), { photoId: placeId, e: point.e, n: point.n, lineId: work.lineIds[0] }],
            }));
            setPlaceId(null);
          }}
        />
        <div className="row">
          {WORK_STATUSES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`btn small ${work.status === item.id ? 'primary' : ''}`}
              onClick={() => setWork({ ...work, status: work.status === item.id ? '' : (item.id as WorkStatus) })}
            >
              {item.label}
            </button>
          ))}
        </div>
        {placeId ? <p className="callout">Tap the map to put the new photo on a spot.</p> : null}
      </section>
      <section id="log-photos" className="stack">
        <DocSlot title="Prestart record" ids={draft.prestartPhotoIds ?? []} busy={busy} onAdd={(list) => void addFiles(list, 'prestart')} onOpen={setPhotoId} onRemove={(id) => drop('prestart', id)} />
        <DocSlot title="Daily costing diary" ids={draft.costingPhotoIds ?? []} busy={busy} onAdd={(list) => void addFiles(list, 'costing')} onOpen={setPhotoId} onRemove={(id) => drop('costing', id)} />
        <DocSlot title="Site photos" ids={draft.photoIds} busy={busy} onAdd={(list) => void addFiles(list, 'site')} onOpen={setPhotoId} onRemove={(id) => drop('site', id)} />
      </section>
      {error ? <p className="callout warn">{error}</p> : null}
      {photoId ? (
        <div className="lightbox" role="dialog" aria-label="Photo">
          <button type="button" className="btn" onClick={() => setPhotoId(null)}>
            Close
          </button>
          <PhotoView id={photoId} large />
        </div>
      ) : null}
    </div>
  );
}

function DocSlot({
  title,
  ids,
  busy,
  onAdd,
  onOpen,
  onRemove,
}: {
  title: string;
  ids: string[];
  busy: boolean;
  onAdd: (list: FileList | null) => void;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const inputId = `photo-${title.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <div className="card stack">
      <h2>
        {title}
        {ids.length === 0 ? <span className="pill due"> Missing</span> : <span className="pill ok"> ✓ {ids.length}</span>}
      </h2>
      <label className="btn" htmlFor={inputId}>
        {busy ? 'Saving photo…' : 'Add photo'}
      </label>
      <input id={inputId} className="sr" type="file" accept="image/*" multiple onChange={(event) => onAdd(event.target.files)} />
      <div className="thumbs">
        {ids.map((id) => (
          <figure key={id}>
            <button type="button" className="thumb-btn" onClick={() => onOpen(id)}>
              <PhotoView id={id} />
            </button>
            <button type="button" className="btn small" onClick={() => onRemove(id)}>
              Remove
            </button>
          </figure>
        ))}
      </div>
    </div>
  );
}
