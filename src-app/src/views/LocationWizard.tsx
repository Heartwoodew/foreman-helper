import { useEffect, useMemo, useState } from 'react';
import { useHeading } from '../heading-context.tsx';
import { ModalFrame } from '../components/ui.tsx';
import { locatedStructures } from '../lib/corrections.ts';
import { fixLabel } from '../lib/rover.ts';
import { surveyBook } from '../lib/survey.ts';
import {
  WIZARD_STEPS,
  calibrationFromDraft,
  emptyDraft,
  feedWarning,
  nearestKnown,
  redoDraft,
  skipDraft,
  standHere,
  standOnKnown,
  summaryLines,
  withCompass,
  withWalk,
  type KnownSpot,
} from '../lib/locationcal.ts';
import { baseSummary } from '../lib/tasklog.ts';
import { useRover } from '../rover-context.tsx';

const TITLES = ['Trimble feed', 'First point', 'True heading', 'Compass', 'Summary'] as const;

export function LocationWizard() {
  const pose = useHeading();
  const { fix, siteJob, importTaskLog } = useRover();
  const [draft, setDraft] = useState(emptyDraft);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (!pose.wizardOpen) return;
    setDraft(emptyDraft());
    setError('');
    setQuery('');
    setPicked(null);
  }, [pose.wizardOpen]);

  const spots = useMemo(() => knownSpots(siteJob.control.map((point) => ({ id: point.id, label: `Control ${point.id}`, e: point.e, n: point.n }))), [siteJob]);
  const here = fix.localE != null && fix.localN != null ? { e: fix.localE, n: fix.localN } : null;
  const list = nearestKnown(
    spots.filter((spot) => (draft.step === 2 && draft.pointA ? spot.id !== draft.pointA.id : true)),
    here,
    query,
  );
  const warning = feedWarning(fix.accuracy, fix.kind);
  const accuracy = fix.accuracy == null ? '—' : `±${fix.accuracy < 10 ? fix.accuracy.toFixed(2) : fix.accuracy.toFixed(0)} m`;

  if (!pose.wizardOpen) return null;

  function gpsNow() {
    if (fix.localE == null || fix.localN == null) return null;
    return { e: fix.localE, n: fix.localN, accuracy: fix.accuracy };
  }

  function confirmPoint() {
    setError('');
    const spot = spots.find((item) => item.id === picked);
    if (!spot) {
      setError('Pick a pit or mark first.');
      return;
    }
    const stood = standOnKnown(spot, gpsNow(), Date.now());
    if (!stood.ok) {
      setError(stood.error);
      return;
    }
    setDraft((current) => ({ ...current, pointA: stood.point, step: 2 }));
    setPicked(null);
    setQuery('');
  }

  function confirmHere() {
    setError('');
    const stood = standHere(gpsNow(), Date.now());
    if (!stood.ok) {
      setError(stood.error);
      return;
    }
    setDraft((current) => ({ ...current, pointA: stood.point, step: 2 }));
  }

  function confirmWalk(straight: boolean) {
    setError('');
    if (!draft.pointA) {
      setError('Stand on the first point before setting the direction.');
      return;
    }
    if (straight) {
      const stood = standHere(gpsNow(), Date.now());
      if (!stood.ok) {
        setError(stood.error);
        return;
      }
      const next = withWalk(draft, { ...stood.point, id: 'walk', label: 'Straight walk' }, true);
      if (next.error) {
        setError(next.error);
        return;
      }
      setDraft(next.draft);
      return;
    }
    const spot = spots.find((item) => item.id === picked);
    if (!spot) {
      setError('Pick the pit you walked to, or use the straight walk.');
      return;
    }
    const stood = standOnKnown(spot, gpsNow(), Date.now());
    if (!stood.ok) {
      setError(stood.error);
      return;
    }
    const next = withWalk(draft, stood.point, false);
    if (next.error) {
      setError(next.error);
      return;
    }
    setDraft(next.draft);
    setPicked(null);
  }

  async function saveCompass() {
    setError('');
    await pose.requestCompass();
    const next = withCompass(draft, pose.compass);
    if (next.error) {
      setError(next.error);
      return;
    }
    setDraft(next.draft);
  }

  function finish() {
    const cal = calibrationFromDraft(draft, pose.projectId, Date.now(), fix.accuracy);
    pose.applyCalibration(cal);
  }

  const preview = calibrationFromDraft(draft, pose.projectId, draft.pointA?.at ?? 0, fix.accuracy);
  const gap = picked && here ? gapTo(spots, picked, here) : null;

  return (
    <ModalFrame className="sheet loc-wizard" labelledBy="loc-title" onClose={pose.closeWizard}>
      <div className="modal-head row spread">
        <div>
          <p className="kicker">Step {draft.step + 1} of {WIZARD_STEPS.length}</p>
          <h2 id="loc-title">{TITLES[draft.step]}</h2>
        </div>
        <button type="button" className="btn small" onClick={pose.closeWizard}>
          Close
        </button>
      </div>
      <div className="modal-body">
        <ol className="loc-dots" aria-label="Calibration steps">
          {TITLES.map((title, index) => (
            <li key={title} className={index === draft.step ? 'on' : index < draft.step ? 'done' : ''}>
              <span>{index + 1}</span>
            </li>
          ))}
        </ol>
        {draft.step === 0 ? (
          <div className="stack">
            <div className={`live-fix${fix.kind === 'fixed' ? ' ok' : ''}`}>
              <strong>{fix.kind === 'off' ? 'No feed' : fixLabel(fix.kind)}</strong>
              <span>Accuracy {accuracy}</span>
              <span>{fix.localE == null ? 'No coordinates yet' : `E ${fix.localE.toFixed(3)}  N ${fix.localN?.toFixed(3)}`}</span>
              <span>{fix.rl == null ? 'RL —' : `RL ${fix.rl.toFixed(3)}`}</span>
            </div>
            {warning ? <p className="callout warn">{warning}</p> : <p>The SPS985 feed is tight enough to calibrate.</p>}
            <div className="stack">
              {baseSummary(siteJob).map((line) => (
                <p key={line} className="fine">{line}</p>
              ))}
            </div>
            <p className="fine">On the Blackview, Trimble Mobile Manager has to be the mock location app. The browser then sees the rover instead of the phone GPS.</p>
            <label className="btn">
              Import Trimble task log
              <input
                className="file-hidden"
                type="file"
                accept=".txt,text/plain"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  void file.text().then((text) => {
                    const note = importTaskLog(text);
                    setError(note ?? '');
                  });
                }}
              />
            </label>
          </div>
        ) : null}
        {draft.step === 1 ? (
          <div className="stack">
            <p>Stand on a pit or survey mark, pick it, then confirm. The phone stores where the rover says you are.</p>
            <label className="field">
              <span>Find a point</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pit number" />
            </label>
            <div className="point-list" role="listbox" aria-label="Known points">
              {list.map((spot) => (
                <button key={spot.id} type="button" className={picked === spot.id ? 'on' : ''} aria-selected={picked === spot.id} onClick={() => setPicked(spot.id)}>
                  {spot.label}
                </button>
              ))}
            </div>
            {gap != null ? <p className="fine">Rover is {gap.toFixed(1)} m from that point.</p> : null}
            <button type="button" className="btn" onClick={confirmHere}>
              No pit here — use where I’m standing
            </button>
          </div>
        ) : null}
        {draft.step === 2 ? (
          <div className="stack">
            <p>
              Walk to a second known point, or walk at least 5 m in a straight line. First point: {draft.pointA?.label ?? 'not set'}.
            </p>
            {draft.pointA?.id !== 'stood' ? (
              <>
                <label className="field">
                  <span>Second point</span>
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pit number" />
                </label>
                <div className="point-list" role="listbox" aria-label="Second point">
                  {list.map((spot) => (
                    <button key={spot.id} type="button" className={picked === spot.id ? 'on' : ''} aria-selected={picked === spot.id} onClick={() => setPicked(spot.id)}>
                      {spot.label}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            <button type="button" className="btn" onClick={() => confirmWalk(true)}>
              I walked 5 m straight
            </button>
          </div>
        ) : null}
        {draft.step === 3 ? (
          <div className="stack">
            <p>Hold the phone level and point the top of the phone the way you walked. This saves the compass correction so the heading stays right when you stand still.</p>
            <div className={`live-fix${pose.compass != null && pose.level ? ' ok' : ''}`}>
              <strong>{pose.compass == null ? 'No compass yet' : pose.level ? 'Phone looks level' : 'Level the phone'}</strong>
              <span>True heading {draft.bearing == null ? '—' : `${draft.bearing.toFixed(0)}°`}</span>
              <span>Compass {pose.compass == null ? '—' : `${pose.compass.toFixed(0)}°`}</span>
            </div>
            <button type="button" className="btn primary" onClick={() => void saveCompass()}>
              Save compass correction
            </button>
          </div>
        ) : null}
        {draft.step === 4 ? (
          <div className="stack">
            <div className="stack">
              {summaryLines(preview).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <div className="stack">
              {baseSummary(siteJob).map((line) => (
                <p key={line} className="fine">{line}</p>
              ))}
            </div>
            <p className="fine">Done turns follow-me and heading-up on for every map and the AR camera.</p>
          </div>
        ) : null}
        {error ? <p className="callout warn" role="alert">{error}</p> : null}
        <div className="loc-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setError('');
              setDraft((current) => redoDraft(current));
            }}
          >
            Redo
          </button>
          {draft.step < 4 ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setError('');
                setDraft((current) => skipDraft(current));
              }}
            >
              Skip
            </button>
          ) : null}
          {draft.step === 0 ? (
            <button type="button" className="btn primary" onClick={() => setDraft((current) => ({ ...current, step: 1 }))}>
              Next
            </button>
          ) : null}
          {draft.step === 1 ? (
            <button type="button" className="btn primary" onClick={confirmPoint}>
              Confirm
            </button>
          ) : null}
          {draft.step === 2 && draft.pointA?.id !== 'stood' ? (
            <button type="button" className="btn primary" onClick={() => confirmWalk(false)}>
              Confirm point
            </button>
          ) : null}
          {draft.step === 4 ? (
            <button type="button" className="btn primary" onClick={finish}>
              Done
            </button>
          ) : null}
        </div>
      </div>
    </ModalFrame>
  );
}

function knownSpots(controls: KnownSpot[]): KnownSpot[] {
  const pits = locatedStructures(surveyBook().structures).flatMap((row) => {
    if (row.e == null || row.n == null) return [];
    const kind = row.type.trim() || 'Point';
    return [{ id: row.id, label: `${kind} ${row.id}`, e: row.e, n: row.n }];
  });
  const seen = new Set(controls.map((point) => point.id));
  return [...controls, ...pits.filter((pit) => !seen.has(pit.id))];
}

function gapTo(spots: KnownSpot[], id: string, here: { e: number; n: number }): number | null {
  const spot = spots.find((item) => item.id === id);
  if (!spot) return null;
  return Math.hypot(spot.e - here.e, spot.n - here.n);
}
