import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { captureSitePhoto, restamp } from '../lib/capture.ts';
import { readDevicePosition } from '../lib/locate.ts';
import { deletePhoto, getPhoto, savePhoto } from '../lib/storage.ts';
import {
  applySurvey,
  boxAround,
  emptyWork,
  structuresInBox,
  WORK_STATUSES,
  type LogWork,
  type PhotoPin,
  type StructureRow,
  type WorkBox,
  type WorkStatus,
} from '../lib/survey.ts';
import type { LogRecord, PhotoMeta } from '../lib/state.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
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
  const { state, update } = useAppState();
  const { project } = useCurrentProject();
  const survey = applySurvey(state.surveyEdits);
  const work = draft.work ?? emptyWork();
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');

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
    const kind = slot === 'prestart' ? 'prestart' : slot === 'costing' ? 'costing' : 'work';
    let asked = false;
    let fix: ReturnType<typeof readDevicePosition> | null = null;
    try {
      const ids: string[] = [];
      const pins: PhotoPin[] = [];
      const saved: Record<string, PhotoMeta> = {};
      for (const file of list) {
        const shot = await captureSitePhoto(
          file,
          {
            projectId: project.id,
            projectName: project.name,
            logId: 'diary',
            entryId: draft.id,
            entryLabel: 'Daily diary',
            kind,
            area: areaLabel(work),
          },
          () => {
            if (!asked) {
              asked = true;
              setHint('Field Helper can add this phone’s location to the stamp. You can say no.');
            }
            fix ??= readDevicePosition();
            return fix;
          },
        );
        const note = await savePhoto(shot.id, shot.original);
        await savePhoto(shot.meta.stampedId, shot.stamped);
        if (note) setError(note);
        onTrack(shot.id);
        ids.push(shot.id);
        saved[shot.id] = shot.meta;
        if (slot === 'site') {
          const spot = work.box ? { e: work.box.e + work.box.w / 2, n: work.box.n + work.box.h / 2 } : undefined;
          if (spot) pins.push({ photoId: shot.id, e: spot.e, n: spot.n, lineId: work.lineIds[0], structureId: work.structureIds[0] });
          else setPlaceId(shot.id);
        }
      }
      update((prev) => ({ ...prev, photoMeta: { ...prev.photoMeta, ...saved } }));
      setDraft((prev) => {
        if (slot === 'prestart') return { ...prev, prestartPhotoIds: [...(prev.prestartPhotoIds ?? []), ...ids] };
        if (slot === 'costing') return { ...prev, costingPhotoIds: [...(prev.costingPhotoIds ?? []), ...ids] };
        return { ...prev, photoIds: [...prev.photoIds, ...ids], pins: [...(prev.pins ?? []), ...pins] };
      });
      if (asked) setHint('');
    } catch {
      setError('That photo could not be saved. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  }

  function drop(slot: 'site' | 'prestart' | 'costing', id: string) {
    const stampedId = state.photoMeta[id]?.stampedId;
    setDraft((prev) => {
      if (slot === 'prestart') return { ...prev, prestartPhotoIds: (prev.prestartPhotoIds ?? []).filter((item) => item !== id) };
      if (slot === 'costing') return { ...prev, costingPhotoIds: (prev.costingPhotoIds ?? []).filter((item) => item !== id) };
      return {
        ...prev,
        photoIds: prev.photoIds.filter((item) => item !== id),
        pins: (prev.pins ?? []).filter((pin) => pin.photoId !== id),
      };
    });
    update((prev) => {
      const photoMeta = { ...prev.photoMeta };
      delete photoMeta[id];
      return { ...prev, photoMeta };
    });
    void deletePhoto(id);
    if (stampedId) void deletePhoto(stampedId);
  }

  async function placePhoto(point: { e: number; n: number }) {
    if (!placeId) return;
    const nearest = nearestPit(survey.structures, point);
    const area = nearest?.id || work.lineIds[0] || areaLabel(work);
    setDraft((prev) => ({
      ...prev,
      pins: [...(prev.pins ?? []).filter((pin) => pin.photoId !== placeId), { photoId: placeId, e: point.e, n: point.n, lineId: nearest?.line || work.lineIds[0], structureId: nearest?.id }],
    }));
    const photoId = placeId;
    const current = state.photoMeta[photoId];
    setPlaceId(null);
    if (!current) return;
    const next = { ...current, area };
    const original = await getPhoto(photoId);
    if (original) {
      const stamped = await restamp(original, next);
      await savePhoto(next.stampedId, stamped);
    }
    update((prev) => ({ ...prev, photoMeta: { ...prev.photoMeta, [photoId]: next } }));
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
          onPoint={(point) => void placePhoto(point)}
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
        <DocSlot title="Prestart record" ids={draft.prestartPhotoIds ?? []} busy={busy} onAdd={(list) => void addFiles(list, 'prestart')} onOpen={setPhotoId} onRemove={(id) => drop('prestart', id)} viewId={shown} />
        <DocSlot title="Daily costing diary" ids={draft.costingPhotoIds ?? []} busy={busy} onAdd={(list) => void addFiles(list, 'costing')} onOpen={setPhotoId} onRemove={(id) => drop('costing', id)} viewId={shown} />
        <DocSlot title="Site photos" ids={draft.photoIds} busy={busy} onAdd={(list) => void addFiles(list, 'site')} onOpen={setPhotoId} onRemove={(id) => drop('site', id)} viewId={shown} />
      </section>
      {hint ? <p className="callout">{hint}</p> : null}
      {error ? <p className="callout warn">{error}</p> : null}
      {photoId ? (
        <div className="lightbox" role="dialog" aria-label="Photo">
          <button type="button" className="btn" onClick={() => setPhotoId(null)}>
            Close
          </button>
          <PhotoView id={state.photoMeta[photoId]?.stampedId || photoId} large />
        </div>
      ) : null}
    </div>
  );

  function shown(id: string) {
    return state.photoMeta[id]?.stampedId || id;
  }
}

function areaLabel(work: LogWork): string {
  if (work.structureIds.length > 0) return work.structureIds.join(', ');
  if (work.lineIds.length > 0) return work.lineIds.join(', ');
  return '';
}

function nearestPit(rows: StructureRow[], point: { e: number; n: number }): StructureRow | undefined {
  let best: StructureRow | undefined;
  let distance = 8;
  for (const row of rows) {
    if (row.e == null || row.n == null) continue;
    const gap = Math.hypot(row.e - point.e, row.n - point.n);
    if (gap <= distance) {
      best = row;
      distance = gap;
    }
  }
  return best;
}

function DocSlot({
  title,
  ids,
  busy,
  onAdd,
  onOpen,
  onRemove,
  viewId,
}: {
  title: string;
  ids: string[];
  busy: boolean;
  onAdd: (list: FileList | null) => void;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
  viewId: (id: string) => string;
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
              <PhotoView id={viewId(id)} />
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
