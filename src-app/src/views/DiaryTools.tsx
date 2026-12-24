import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { captureSitePhoto, restamp } from '../lib/capture.ts';
import { locatedStructures } from '../lib/corrections.ts';
import { placeForPhoto } from '../lib/photolocate.ts';
import { pipeWorkLabel, pitWorkLabel } from '../lib/workpick.ts';
import { cancelWork, finishWork, loadWorkProgress, openWork, saveWorkProgress, setWorkStatus, type WorkPin, type WorkProgress } from '../lib/workprogress.ts';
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
import type { LogRecord, PhotoFix, PhotoMeta } from '../lib/state.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { DiaryFold } from './DiaryFold.tsx';
import { PhotoPlace } from './PhotoPlace.tsx';
import { PhotoNoteEditor } from './PhotoNote.tsx';
import { PhotoRoll } from './PhotoRoll.tsx';
import { PhotoView } from './PhotoView.tsx';
import { SiteMap } from './SiteMap.tsx';

export function DiaryTools({
  draft,
  setDraft,
  focus,
  onTrack,
  part = 'all',
  onRead,
}: {
  draft: LogRecord;
  setDraft: (action: SetStateAction<LogRecord>, when?: 'text' | 'now' | 'keep') => void;
  focus: 'photo' | 'work' | null;
  onTrack: (id: string) => void;
  part?: 'all' | 'forms' | 'rest';
  onRead?: (kind: 'prestart' | 'costing', file: Blob) => Promise<void>;
}) {
  const { state, update } = useAppState();
  const { project } = useCurrentProject();
  const survey = applySurvey(state.surveyEdits);
  const structures = useMemo(
    () => locatedStructures(survey.structures, state.surveyEdits.structures),
    [survey.structures, state.surveyEdits.structures],
  );
  const work = draft.work ?? emptyWork();
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [progress, setProgress] = useState<WorkProgress>(() => loadWorkProgress(project.id));
  const [finder, setFinder] = useState('');
  const [photoAnchor, setPhotoAnchor] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (part === 'forms') return;
    setPhotoAnchor(document.getElementById('diary-photo-anchor'));
  }, [part]);

  useEffect(() => {
    const id = focus === 'work' ? 'work-map' : focus === 'photo' ? 'log-photos' : '';
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, [focus]);

  useEffect(() => {
    setProgress(loadWorkProgress(project.id));
  }, [project.id]);

  function setWork(next: LogWork) {
    setDraft((prev) => ({ ...prev, work: next }));
  }

  function remember(next: WorkProgress) {
    setProgress(next);
    saveWorkProgress(project.id, next);
  }

  function focusPin(pin: Omit<WorkPin, 'status' | 'finished'>, nextWork: LogWork) {
    const opened = openWork(progress, pin);
    remember(opened);
    const active = opened.items.find((item) => item.id === opened.activeId && !item.finished);
    setWork({ ...nextWork, status: active?.status || nextWork.status });
  }

  function toggleStructure(id: string) {
    const row = structures.find((item) => item.id === id);
    const structureIds = [...new Set([...work.structureIds, id])];
    const lineIds = new Set(work.lineIds);
    if (row) lineIds.add(row.line);
    const picked = structures.filter((item) => structureIds.includes(item.id));
    focusPin({ id, kind: 'pit', label: pitWorkLabel(id) }, { ...work, structureIds, lineIds: [...lineIds], box: boxAround(picked, 6) ?? work.box });
  }

  function togglePipe(id: string) {
    const pipe = survey.pipes.find((item) => item.id === id);
    if (!pipe) return;
    const lineIds = work.lineIds.includes(pipe.line) ? work.lineIds : [...work.lineIds, pipe.line];
    const structureIds = [...new Set([...work.structureIds, pipe.from, pipe.to])];
    const picked = structures.filter((item) => structureIds.includes(item.id));
    focusPin(
      { id, kind: 'pipe', label: pipeWorkLabel(pipe.from, pipe.to) },
      { ...work, lineIds, structureIds, box: boxAround(picked, 6) ?? work.box },
    );
  }

  function applyBox(box: WorkBox) {
    const inside = structuresInBox(structures, box);
    setWork({
      ...work,
      box,
      structureIds: [...new Set([...work.structureIds, ...inside.map((row) => row.id)])],
      lineIds: [...new Set([...work.lineIds, ...inside.map((row) => row.line)])],
    });
  }

  async function addFiles(list: FileList | File[] | null, slot: 'site' | 'prestart' | 'costing') {
    const files = list ? Array.from(list) : [];
    if (files.length === 0) return;
    setBusy(true);
    setError('');
    const kind = slot === 'prestart' ? 'prestart' : slot === 'costing' ? 'costing' : 'work';
    let asked = false;
    let fix: ReturnType<typeof readDevicePosition> | null = null;
    try {
      const ids: string[] = [];
      const pins: PhotoPin[] = [];
      const saved: Record<string, PhotoMeta> = {};
      for (const file of files) {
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
        if (slot === 'site' && shot.meta.fix) {
          const place = shot.meta.fix;
          const { match } = placeForPhoto(shot.meta, structures, survey.pipes);
          const area = match ? (match.kind === 'line' ? `${match.fromId} → ${match.toId}` : match.pitId || shot.meta.area) : shot.meta.area;
          if (area && area !== shot.meta.area) {
            shot.meta = { ...shot.meta, area, fix: place };
            const stamped = await restamp(shot.original, shot.meta);
            await savePhoto(shot.meta.stampedId, stamped);
          }
          pins.push({
            photoId: shot.id,
            e: place.localE,
            n: place.localN,
            lineId: match?.lineId || work.lineIds[0],
            structureId: match?.kind === 'pit' ? match.pitId : match?.fromId || work.structureIds[0],
          });
        } else if (slot === 'site') {
          const spot = work.box ? { e: work.box.e + work.box.w / 2, n: work.box.n + work.box.h / 2 } : undefined;
          if (spot) pins.push({ photoId: shot.id, e: spot.e, n: spot.n, lineId: work.lineIds[0], structureId: work.structureIds[0] });
          else setPlaceId(shot.id);
        }
        saved[shot.id] = shot.meta;
      }
      update((prev) => ({ ...prev, photoMeta: { ...prev.photoMeta, ...saved } }));
      setDraft((prev) => {
        if (slot === 'prestart') return { ...prev, prestartPhotoIds: [...(prev.prestartPhotoIds ?? []), ...ids] };
        if (slot === 'costing') return { ...prev, costingPhotoIds: [...(prev.costingPhotoIds ?? []), ...ids] };
        return { ...prev, photoIds: [...prev.photoIds, ...ids], pins: [...(prev.pins ?? []), ...pins] };
      }, slot === 'site' ? 'now' : 'keep');
      if (asked) setHint('');
      if (slot !== 'site' && onRead) {
        for (const file of files) await onRead(slot, file);
      }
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
    const nearest = nearestPit(structures, point);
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

  async function commitPlace(photoId: string, nextFix: PhotoFix) {
    const current = state.photoMeta[photoId];
    if (!current?.fix) return;
    const nextMeta: PhotoMeta = { ...current, fix: nextFix };
    const { match } = placeForPhoto(nextMeta, structures, survey.pipes);
    const area = match ? (match.kind === 'line' ? `${match.fromId} → ${match.toId}` : match.pitId || '') : areaLabel(work);
    const next = { ...nextMeta, area };
    const original = await getPhoto(photoId);
    if (original) {
      const stamped = await restamp(original, next);
      await savePhoto(next.stampedId, stamped);
    }
    update((prev) => ({ ...prev, photoMeta: { ...prev.photoMeta, [photoId]: next } }));
    setDraft((prev) => ({
      ...prev,
      pins: (prev.pins ?? []).map((pin) =>
        pin.photoId === photoId
          ? {
              ...pin,
              lineId: match?.lineId,
              structureId: match?.kind === 'pit' ? match.pitId : match?.fromId,
            }
          : pin,
      ),
    }));
  }

  const openItems = progress.items.filter((item) => !item.finished);
  const active = openItems.find((item) => item.id === progress.activeId) ?? openItems[0];
  const matches = useMemo(() => {
    const needle = finder.trim().toLowerCase();
    if (!needle) return [];
    const pitHits = structures
      .filter((row) => row.e != null && `${row.id} ${row.line} ${row.type}`.toLowerCase().includes(needle))
      .slice(0, 6)
      .map((row) => ({ kind: 'pit' as const, id: row.id, label: pitWorkLabel(row.id) }));
    const pipeHits = survey.pipes
      .filter((pipe) => `${pipe.id} ${pipe.from} ${pipe.to} ${pipe.line}`.toLowerCase().includes(needle))
      .slice(0, 6)
      .map((pipe) => ({ kind: 'pipe' as const, id: pipe.id, label: pipeWorkLabel(pipe.from, pipe.to) }));
    return [...pitHits, ...pipeHits].slice(0, 8);
  }, [finder, survey.pipes, structures]);

  const sitePhotos = (
    <PhotoRoll
      id="log-photos"
      plain
      prominent
      addLabel="Add photos"
      title="Photos"
      storageKey="diary-site"
      ids={draft.photoIds}
      busy={busy}
      onAdd={(list) => void addFiles(list, 'site')}
      onOpen={setPhotoId}
      onRemove={(id) => drop('site', id)}
      displayId={shown}
      annotate={(id) => (
        <>
          <PhotoPlace meta={state.photoMeta[id]} structures={structures} pipes={survey.pipes} onChange={(next) => void commitPlace(id, next)} />
          <PhotoNoteEditor photoId={id} />
        </>
      )}
    />
  );
  const forms = (
    <>
      <PhotoRoll plain title="Prestart" storageKey="diary-prestart" ids={draft.prestartPhotoIds ?? []} busy={busy} onAdd={(list) => void addFiles(list, 'prestart')} onOpen={setPhotoId} onRemove={(id) => drop('prestart', id)} displayId={shown} />
      <PhotoRoll plain title="Daily costing" storageKey="diary-costing" ids={draft.costingPhotoIds ?? []} busy={busy} onAdd={(list) => void addFiles(list, 'costing')} onOpen={setPhotoId} onRemove={(id) => drop('costing', id)} displayId={shown} />
    </>
  );
  const marked = Boolean(work.status || work.lineIds.length > 0 || work.structureIds.length > 0 || work.box);
  const rest = (
    <>
      <DiaryFold id="work-map" title="Mark work" startOpen={marked || focus === 'work'}>
        {openItems.map((item) => (
          <article key={`${item.kind}-${item.id}`} className={item.id === active?.id ? 'card stack work-open' : 'card stack'}>
            <p className="kicker">In progress</p>
            <h3>{item.label}</h3>
            <div className="row">
              {WORK_STATUSES.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  className={`btn small ${item.status === step.id ? 'primary' : ''}`}
                  onClick={() => {
                    const status = item.status === step.id ? '' : (step.id as WorkStatus);
                    const next = setWorkStatus({ ...progress, activeId: item.id }, item.id, status);
                    remember(next);
                    setWork({ ...work, status });
                  }}
                >
                  {step.label}
                </button>
              ))}
            </div>
            <div className="row">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  remember(finishWork(progress, item.id));
                  setWork({ ...work, status: 'tested' });
                }}
              >
                Mark finished
              </button>
              <button type="button" className="btn" onClick={() => remember(cancelWork(progress, item.id))}>
                Cancel
              </button>
            </div>
          </article>
        ))}
        <p className="fine">Tap a pit or pipe. It stays in progress until you mark it finished.</p>
        <label className="field">
          <span>Find a pit or pipe</span>
          <input value={finder} placeholder="2/1A or 1/1B" onChange={(event) => setFinder(event.target.value)} />
        </label>
        {matches.length > 0 ? (
          <div className="stack work-matches">
            {matches.map((item) => (
              <button
                key={`${item.kind}-${item.id}`}
                type="button"
                className="list-link"
                onClick={() => {
                  if (item.kind === 'pit') toggleStructure(item.id);
                  else togglePipe(item.id);
                  setFinder('');
                }}
              >
                <strong>{item.label}</strong>
              </button>
            ))}
          </div>
        ) : null}
        <SiteMap
          structures={structures}
          pipes={survey.pipes}
          visible={() => true}
          areas={[]}
          pins={(draft.pins ?? []).flatMap((pin) => (pin.e != null && pin.n != null ? [{ id: pin.photoId, e: pin.e, n: pin.n, photoId: pin.photoId }] : []))}
          activeIds={active ? [active.id] : []}
          progressIds={openItems.map((item) => item.id)}
          finishedIds={progress.items.filter((item) => item.finished).map((item) => item.id)}
          activeBox={work.box}
          sheets={{}}
          opacity={0}
          mode={placeId ? 'place' : 'mark'}
          onStructure={toggleStructure}
          onPipe={togglePipe}
          onBox={applyBox}
          onPoint={(point) => void placePhoto(point)}
        />
        {active ? <p className="work-pick">{active.label}</p> : <p className="fine">Nothing selected.</p>}
        {placeId ? <p className="callout">Tap the map to put the new photo on a spot.</p> : null}
      </DiaryFold>
    </>
  );

  const photoBlock: ReactNode = (
    <>
      {sitePhotos}
      {hint ? <p className="callout">{hint}</p> : null}
      {error ? <p className="callout warn">{error}</p> : null}
    </>
  );

  return (
    <div className={part === 'rest' ? 'stack work-rest' : 'stack'}>
      {part === 'rest' ? null : forms}
      {part === 'forms' ? null : rest}
      {part === 'forms' && hint ? <p className="callout">{hint}</p> : null}
      {part === 'forms' && error ? <p className="callout warn">{error}</p> : null}
      {part === 'forms' ? null : photoAnchor ? createPortal(photoBlock, photoAnchor) : photoBlock}
      {photoId ? (
        <div className="lightbox" role="dialog" aria-label="Photo">
          <div className="sheet-bar">
            <button type="button" className="back-arrow" data-back aria-label="Back" onClick={() => setPhotoId(null)}>←</button>
            <button type="button" className="btn" data-close onClick={() => setPhotoId(null)}>Close</button>
          </div>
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

