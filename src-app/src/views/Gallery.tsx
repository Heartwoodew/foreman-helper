import { useEffect, useState } from 'react';
import { formatLogDate } from '../lib/dates.ts';
import { AuDate } from '../components/ui.tsx';
import { bindSheet } from '../lib/sheet-history.ts';
import {
  PHOTO_KINDS,
  areaChoices,
  collectGallery,
  dayPhotos,
  filterGallery,
  groupGallery,
  kindLabel,
  type GalleryFilter,
  type GalleryPhoto,
} from '../lib/gallery.ts';
import type { LogId, LogRecord, PhotoMeta } from '../lib/state.ts';
import { PhotoNoteEditor } from './PhotoNote.tsx';
import { PhotoView } from './PhotoView.tsx';

export function DayGallery({
  date,
  logs,
  photoMeta,
  projectId,
}: {
  date: string;
  logs: Partial<Record<LogId, LogRecord[]>>;
  photoMeta: Record<string, PhotoMeta>;
  projectId: string;
}) {
  const photos = dayPhotos(collectGallery(logs, photoMeta, projectId), date);
  return (
    <section className="stack" aria-label="Day’s photos">
      <h2>Photos · {formatLogDate(date)}</h2>
      {photos.length === 0 ? <p className="card">No photos on this day yet.</p> : <PhotoGrid photos={photos} />}
    </section>
  );
}

export function ProjectGallery({
  logs,
  photoMeta,
  projectId,
}: {
  logs: Partial<Record<LogId, LogRecord[]>>;
  photoMeta: Record<string, PhotoMeta>;
  projectId: string;
}) {
  const all = collectGallery(logs, photoMeta, projectId);
  const [filter, setFilter] = useState<GalleryFilter>({ from: '', to: '', area: 'all', kind: 'all' });
  const photos = filterGallery(all, filter);
  const days = groupGallery(photos);
  const areas = areaChoices(all);
  return (
    <div className="stack">
      <a className="back" href="#/project">
        Project
      </a>
      <header className="page-intro">
        <p className="kicker">Project</p>
        <h1>Photo gallery</h1>
        <p>Newest day first, then the work area or pit. These stay on this phone.</p>
      </header>
      <div className="row">
        <label className="field grow">
          <span>From</span>
          <AuDate label="From" value={filter.from} onChange={(iso) => setFilter({ ...filter, from: iso })} />
        </label>
        <label className="field grow">
          <span>To</span>
          <AuDate label="To" value={filter.to} onChange={(iso) => setFilter({ ...filter, to: iso })} />
        </label>
      </div>
      <label className="field">
        <span>Work area or pit</span>
        <select value={filter.area} onChange={(event) => setFilter({ ...filter, area: event.target.value })}>
          <option value="all">All work areas</option>
          {areas.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </select>
      </label>
      <div className="wrap-bar" role="group" aria-label="Photo type">
        {PHOTO_KINDS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`btn small ${filter.kind === item.id ? 'primary' : ''}`}
            aria-pressed={filter.kind === item.id}
            onClick={() => setFilter({ ...filter, kind: item.id })}
          >
            {item.label}
          </button>
        ))}
      </div>
      {days.length === 0 ? (
        <div className="card empty-photos">
          <p>No photos yet</p>
          <a className="btn primary" href="#/logs/diary/photo">Add photo</a>
        </div>
      ) : null}
      {days.map((day) => (
        <section key={day.date} className="stack">
          <h2>{formatLogDate(day.date)}</h2>
          {day.areas.map((group) => (
            <div key={group.area} className="stack">
              <h3>{group.area}</h3>
              <PhotoGrid photos={group.photos} linkOut />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function PhotoGrid({ photos, linkOut }: { photos: GalleryPhoto[]; linkOut?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <div className="gallery">
        {photos.map((photo, index) => (
          <figure key={photo.id}>
            <button type="button" className="thumb-btn" onClick={() => setOpen(index)}>
              <PhotoView id={photo.displayId} />
              <span className="sr">
                {photo.entryLabel}, {photo.area}, {photo.timeLabel}, {photo.placeLabel}
              </span>
            </button>
            <figcaption className="gallery-cap">
              <strong>{kindLabel(photo.kind)}</strong>
              <span>{photo.entryLabel}</span>
              <span>{photo.area}</span>
              {photo.featureLabel ? <span>{photo.featureLabel}</span> : null}
              {photo.featureLabel ? <PhotoNoteEditor photoId={photo.id} /> : null}
              <span>
                {photo.timeLabel} · {photo.placeLabel}
              </span>
              {linkOut ? (
                <span className="row">
                  <a className="btn small" href={`#/logs/${photo.logId}/${photo.entryId}`}>
                    Log
                  </a>
                  <a className="btn small" href={`#/project/photo/${photo.id}`}>
                    Map
                  </a>
                </span>
              ) : null}
            </figcaption>
          </figure>
        ))}
      </div>
      {open != null ? <PhotoLightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

export function PhotoLightbox({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: GalleryPhoto[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const photo = photos[index];
  useEffect(() => {
    const unbind = bindSheet(() => {
      onClose();
    });
    return () => {
      unbind();
    };
  }, [onClose]);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') onIndex(Math.min(photos.length - 1, index + 1));
      if (event.key === 'ArrowLeft') onIndex(Math.max(0, index - 1));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, onClose, onIndex, photos.length]);
  if (!photo) return null;
  return (
    <div
      className="lightbox"
      role="dialog"
      aria-label="Photo"
      onPointerDown={(event) => {
        const start = event.clientX;
        const target = event.currentTarget;
        function up(next: PointerEvent) {
          const delta = next.clientX - start;
          if (delta < -48) onIndex(Math.min(photos.length - 1, index + 1));
          if (delta > 48) onIndex(Math.max(0, index - 1));
          target.removeEventListener('pointerup', up);
        }
        target.addEventListener('pointerup', up);
      }}
    >
      <div className="sheet-bar">
        <button type="button" className="back-arrow" data-back aria-label="Back" onClick={onClose}>←</button>
        <button type="button" className="btn" data-close onClick={onClose}>
          Close
        </button>
        <span className="fine">
          {index + 1} of {photos.length}
        </span>
      </div>
      <div className="lightbox-stage">
        <PhotoView id={photo.displayId} large />
      </div>
      <p className="gallery-cap">
        <strong>{kindLabel(photo.kind)}</strong>
        <span>{photo.entryLabel}</span>
        <span>{photo.area}</span>
        <span>{photo.stampWhen}</span>
        <span>{photo.placeLabel}</span>
        {photo.featureLabel ? <span>{photo.featureLabel}</span> : null}
      </p>
      {photo.featureLabel ? <PhotoNoteEditor photoId={photo.id} /> : null}
      <div className="row">
        <button type="button" className="btn" disabled={index === 0} onClick={() => onIndex(index - 1)}>
          Previous
        </button>
        <button type="button" className="btn" disabled={index >= photos.length - 1} onClick={() => onIndex(index + 1)}>
          Next
        </button>
      </div>
      <div className="row">
        <a className="btn" href={`#/logs/${photo.logId}/${photo.entryId}`}>
          Open log
        </a>
        <a className="btn" href={`#/project/photo/${photo.id}`}>
          Show on map
        </a>
      </div>
    </div>
  );
}
