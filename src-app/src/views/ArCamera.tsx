import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { candidatePool, proposeAlignment, sightsFromHits, updateLock, type AlignLock } from '../lib/aralign.ts';
import { arViewYaw, trustTrimblePose } from '../lib/heading.ts';
import { useHeading } from '../heading-context.tsx';
import { useRover } from '../rover-context.tsx';
import { detectSiteFeatures, type Frame } from '../lib/arvision.ts';
import { wgsToLocal } from '../lib/mga.ts';
import { rememberSample, watchGps, watchOrientation, type LiveGps, type LivePose } from '../lib/arsensors.ts';
import {
  GPS_NOTE,
  STAND_MS,
  accuracyText,
  aimHeadingOffset,
  averageGps,
  badgeText,
  buildArNetwork,
  clearLineUp,
  collectOverlay,
  headingLine,
  loadArCalibration,
  makeStand,
  manualLocks,
  nudgeFromDrag,
  orderKnownPoints,
  pairHeadingOffset,
  parseMarkCoordinates,
  placeUser,
  projectLocal,
  readArDemo,
  referenceAge,
  saveArCalibration,
  seedDemoStand,
  viewHeading,
  type ArCalibration,
  type ArDemo,
  type GpsSample,
  type KnownPoint,
} from '../lib/arview.ts';
import type { PipeRow, StructureRow, SurveyLine } from '../lib/survey.ts';
import { drawOverlay, fitCanvas, paintSiteBackdrop } from './ar-draw.ts';
import { mountArScene } from './ar-scene.ts';
import './ar-camera.css';

type Sheet = 'stand' | 'aim' | 'pair' | 'nudge' | 'menu' | 'mark' | null;
type AverageMode = 'stand' | 'pair';

const IDLE_POSE: LivePose = { heading: null, pitch: 0, roll: 0, compass: false };

export function ArCamera({
  projectId,
  structures,
  pipes,
  lines,
  stream,
  onClose,
  preferredPitIds = [],
  preferredLineIds = [],
}: {
  projectId: string;
  structures: StructureRow[];
  pipes: PipeRow[];
  lines: SurveyLine[];
  stream: MediaStream | null;
  onClose: () => void;
  /** Installed pits and lines, plus pits with a field correction. Empty means match any nearby design. */
  preferredPitIds?: string[];
  preferredLineIds?: string[];
}) {
  const demo = useMemo(() => readArDemo(), []);
  const live = useHeading();
  const { fix: rover } = useRover();
  const liveRef = useRef(live);
  liveRef.current = live;
  const [cal, setCal] = useState<ArCalibration>(() => seedDemoStand(loadArCalibration(projectId), demo, buildArNetwork(structures, pipes, lines, []).points));
  const [sheet, setSheet] = useState<Sheet>(null);
  const [query, setQuery] = useState('');
  const [gps, setGps] = useState<LiveGps | null>(demo ? { latitude: demo.latitude, longitude: demo.longitude, accuracy: demo.accuracy } : null);
  const [compass, setCompass] = useState(demo ? demo.compass : false);
  const [averaging, setAveraging] = useState<{ mode: AverageMode; point: KnownPoint; started: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState('');
  const [markName, setMarkName] = useState('');
  const [markE, setMarkE] = useState('');
  const [markN, setMarkN] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [autoLock, setAutoLock] = useState<AlignLock | null>(null);
  const [autoNote, setAutoNote] = useState('Looking for a pit opening or a pipe in the trench.');
  const [autoPaused, setAutoPaused] = useState(false);
  const [sampleCount, setSampleCount] = useState(0);

  const calRef = useRef(cal);
  const gpsRef = useRef<LiveGps | null>(gps);
  const poseRef = useRef<LivePose>(demo ? { heading: demo.heading, pitch: demo.pitch, roll: demo.roll, compass: demo.compass } : IDLE_POSE);
  const samplesRef = useRef<GpsSample[]>([]);
  const averagingRef = useRef(averaging);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLCanvasElement | null>(null);
  const backRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const autoRef = useRef<AlignLock | null>(null);
  const streakRef = useRef(0);
  const pausedRef = useRef(false);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);
  const preferredRef = useRef({ pits: preferredPitIds, lines: preferredLineIds });

  const network = useMemo(
    () => buildArNetwork(structures, pipes, lines, cal.marks),
    [structures, pipes, lines, cal.marks],
  );
  const networkRef = useRef(network);
  const tubeKey = network.runs.map((run) => run.id).join('|');

  useLayoutEffect(() => {
    calRef.current = cal;
    averagingRef.current = averaging;
    networkRef.current = network;
    preferredRef.current = { pits: preferredPitIds, lines: preferredLineIds };
    const usable = cal.autoAlign !== false && !autoPaused && autoLock && !manualLocks(cal);
    autoRef.current = usable ? autoLock : null;
  });

  useEffect(() => {
    const timer = window.setTimeout(() => saveArCalibration(projectId, calRef.current), 200);
    return () => window.clearTimeout(timer);
  }, [projectId, cal]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 7000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (demo) return;
    const stopGps = watchGps(
      (fix) => {
        gpsRef.current = fix;
        setGps(fix);
        if (averagingRef.current) {
          rememberSample(samplesRef.current, fix);
          setSampleCount(samplesRef.current.length);
        }
      },
      () => {
        gpsRef.current = null;
        setGps(null);
      },
    );
    const stopPose = watchOrientation((pose) => {
      poseRef.current = pose;
      setCompass(pose.compass);
    });
    return () => {
      stopGps();
      stopPose();
    };
  }, [demo]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    if (!demo?.backdrop) return;
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
    };
    image.src = demo.backdrop;
  }, [demo]);

  useEffect(() => {
    const host = stageRef.current;
    const labels = labelRef.current;
    if (!host || !labels) return;
    let scene: ReturnType<typeof mountArScene> | null = null;
    let flatRuns = false;
    try {
      scene = mountArScene(host, networkRef.current.runs);
    } catch {
      flatRuns = true;
    }
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const width = host.clientWidth;
      const height = host.clientHeight;
      scene?.resize();
      fitCanvas(labels, width, height);
      paintBackdrop(backRef.current, width, height, demo, imageRef.current);
      const fix = gpsRef.current;
      const pose = poseRef.current;
      const current = calRef.current;
      if (!fix || width < 2 || height < 2) {
        scene?.render();
        const ctx = labels.getContext('2d');
        ctx?.clearRect(0, 0, labels.width, labels.height);
        return;
      }
      const local = wgsToLocal(fix.latitude, fix.longitude);
      const trust = trustTrimblePose(fix.accuracy);
      const shift = trust ? null : autoRef.current;
      const user = placeUser(local.e, local.n, current, shift, trust);
      const heading = arViewYaw(fix.accuracy, liveRef.current.heading, viewHeading(pose.heading, current, shift)).yaw;
      const pitch = pose.heading == null && pose.pitch === 0 && !demo ? -8 : pose.pitch;
      const view = { heading, pitch, roll: pose.roll };
      scene?.setView(user.e, user.n, view, current.fovH);
      scene?.render();
      const items = collectOverlay(
        networkRef.current,
        user,
        (e, n, u) => projectLocal({ e, n, u }, user, view, width, height, current.fovH),
        width,
        height,
        current.stand?.pointId ?? null,
        flatRuns,
      );
      drawOverlay(labels, items);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      scene?.dispose();
    };
  }, [tubeKey, demo]);

  useEffect(() => {
    const timer = window.setInterval(scanFrame, 450);
    return () => window.clearInterval(timer);
  }, [demo]);

  function scanFrame() {
    const current = calRef.current;
    if (current.autoAlign === false || pausedRef.current) return;
    if (manualLocks(current)) {
      setAutoNote('Manual line-up is on. Auto-align stays off until you reset that nudge or stand.');
      return;
    }
    const frame = grabCameraFrame(videoRef.current, backRef.current, scratchRef);
    const host = stageRef.current;
    const fix = gpsRef.current;
    if (!frame || !host || !fix) {
      setAutoNote('Looking. The camera picture is not ready yet.');
      return;
    }
    const hits = detectSiteFeatures(frame);
    const local = wgsToLocal(fix.latitude, fix.longitude);
    const pose = poseRef.current;
    const trust = trustTrimblePose(fix.accuracy);
    const user = placeUser(local.e, local.n, current, null, trust);
    const heading = arViewYaw(fix.accuracy, liveRef.current.heading, viewHeading(pose.heading, current, trust ? null : undefined)).yaw;
    const pitch = pose.heading == null && pose.pitch === 0 && !demo ? -8 : pose.pitch;
    const view = { heading, pitch, roll: pose.roll };
    const sights = sightsFromHits(hits, host.clientWidth, host.clientHeight, frame.width, frame.height, view, user, current.fovH);
    const pool = candidatePool(networkRef.current, preferredRef.current.pits, preferredRef.current.lines);
    const proposal = sights.length > 0 ? proposeAlignment(sights, pool) : null;
    if (proposal && trustTrimblePose(fix.accuracy)) {
      proposal.offsetE = 0;
      proposal.offsetN = 0;
    }
    const decision = updateLock(autoRef.current, proposal, streakRef.current, Date.now());
    streakRef.current = decision.streak;
    if (decision.lock) autoRef.current = decision.lock;
    setAutoLock(decision.lock);
    setAutoNote(decision.held || proposal?.note || decision.lock?.note || 'Looking. No clear pit opening or straight pipe in the trench yet.');
  }

  function undoAuto() {
    pausedRef.current = true;
    setAutoPaused(true);
    autoRef.current = null;
    streakRef.current = 0;
    setAutoLock(null);
    setAutoNote('Auto-align undone. Turn it off and on to try again.');
  }

  useEffect(() => {
    if (!averaging) return;
    const timer = window.setInterval(() => {
      const ms = Date.now() - averaging.started;
      setElapsed(ms);
      if (ms >= STAND_MS) finishAverage();
    }, 200);
    return () => window.clearInterval(timer);
    // finishAverage reads refs. The interval restarts only when a new stand begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [averaging]);

  function finishAverage() {
    const session = averagingRef.current;
    if (!session) return;
    averagingRef.current = null;
    setAveraging(null);
    const mean = averageGps(samplesRef.current);
    if (!mean) {
      setMessage('No GPS fix. Step into the open and try again.');
      return;
    }
    const local = wgsToLocal(mean.latitude, mean.longitude);
    if (session.mode === 'stand' && trustTrimblePose(mean.accuracy)) {
      setMessage('RTK position is already in use. Aim here still sets the heading.');
      return;
    }
    if (session.mode === 'stand') {
      const stand = makeStand(session.point, local.e, local.n, mean.accuracy, mean.samples, Date.now());
      setCal((current) => ({ ...current, stand, pair: null }));
      setMessage(`Lined up on ${session.point.label}. ${mean.samples} GPS samples, ±${mean.accuracy.toFixed(1)} m.`);
      return;
    }
    const stand = calRef.current.stand;
    if (!stand) {
      setMessage('Stand on the first point before the second one.');
      return;
    }
    const pair = pairHeadingOffset(stand.anchorE, stand.anchorN, local.e, local.n, stand, session.point.e, session.point.n);
    if (!pair) {
      setMessage('That point is too close to the first one to fix the direction.');
      return;
    }
    setCal((current) => ({
      ...current,
      pair: {
        pointId: session.point.id,
        label: session.point.label,
        headingOffset: pair.headingOffset,
        at: Date.now(),
        samples: mean.samples,
        designMetres: pair.designMetres,
        gpsMetres: pair.gpsMetres,
      },
    }));
    const gap = Math.abs(pair.designMetres - pair.gpsMetres);
    const lengthNote =
      gap > 2
        ? ` Design ${pair.designMetres.toFixed(1)} m, GPS ${pair.gpsMetres.toFixed(1)} m. The direction is used. The length is not scaled.`
        : '';
    setMessage(`Direction set from ${session.point.label}.${lengthNote}`);
  }

  function beginAverage(mode: AverageMode, point: KnownPoint) {
    if (mode === 'pair' && !calRef.current.stand) {
      setMessage('Stand on a first point, then stand on the second.');
      setSheet('stand');
      return;
    }
    samplesRef.current = [];
    const fix = gpsRef.current;
    if (fix) rememberSample(samplesRef.current, fix);
    setSampleCount(samplesRef.current.length);
    const session = { mode, point, started: Date.now() };
    averagingRef.current = session;
    setElapsed(0);
    setAveraging(session);
    setSheet(null);
  }

  function aimAt(point: KnownPoint) {
    const fix = gpsRef.current;
    if (!fix) {
      setMessage('No GPS yet. Aim needs a position.');
      return;
    }
    const local = wgsToLocal(fix.latitude, fix.longitude);
    const user = placeUser(local.e, local.n, calRef.current);
    const compassHeading = poseRef.current.heading ?? 0;
    const offset = aimHeadingOffset(user.e, user.n, point.e, point.n, compassHeading);
    if (offset == null) {
      setMessage('Step off that point, then aim the crosshair at it.');
      return;
    }
    setCal((current) => ({
      ...current,
      aim: { pointId: point.id, label: point.label, headingOffset: offset, at: Date.now() },
    }));
    setSheet(null);
    setMessage(poseRef.current.compass ? `Heading set on ${point.label}.` : `Heading set on ${point.label}. This device has no compass, so the slider can still fine-tune it.`);
  }

  function choosePoint(point: KnownPoint) {
    if (sheet === 'aim') aimAt(point);
    else if (sheet === 'pair') beginAverage('pair', point);
    else beginAverage('stand', point);
  }

  function addMark() {
    const parsed = parseMarkCoordinates(markE, markN);
    if (!parsed) {
      setMessage('Enter an easting and a northing. Local grid or MGA zone 56 both work.');
      return;
    }
    const name = markName.trim() || 'Mark';
    const mark = { id: `mark-${Date.now().toString(36)}`, name, e: parsed.e, n: parsed.n };
    setCal((current) => ({ ...current, marks: [...current.marks, mark].slice(-40) }));
    setMarkName('');
    setMarkE('');
    setMarkN('');
    setSheet('stand');
    setMessage(`${name} is saved on this project.`);
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (sheet === 'stand' || sheet === 'aim' || sheet === 'pair' || sheet === 'mark') return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, label, a, textarea, .ar-sheet')) return;
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (trustTrimblePose(gpsRef.current?.accuracy ?? null)) return;
    const width = stageRef.current?.clientWidth ?? 1;
    const heading = viewHeading(poseRef.current.heading, calRef.current);
    const shift = nudgeFromDrag(dx, dy, heading, calRef.current.fovH, width);
    setCal((current) => ({
      ...current,
      nudgeE: clampNudge(current.nudgeE + shift.e),
      nudgeN: clampNudge(current.nudgeN + shift.n),
    }));
  }

  const user = useMemo(() => {
    if (!gps) return null;
    const local = wgsToLocal(gps.latitude, gps.longitude);
    return placeUser(local.e, local.n, cal, null, trustTrimblePose(gps.accuracy));
  }, [gps, cal]);
  const points = orderKnownPoints(network.points, user).filter((point) => {
    const hay = `${point.label} ${point.detail}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });
  const badge = badgeText(cal, now);
  const heading = headingLine(cal, now);
  const left = averaging ? Math.max(0, Math.ceil((STAND_MS - elapsed) / 1000)) : 0;

  return (
    <div
      className="ar-root"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => {
        dragRef.current = null;
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
    >
      <canvas ref={backRef} className="ar-backdrop" aria-hidden="true" />
      <video ref={videoRef} className="ar-video" autoPlay playsInline muted />
      <div ref={stageRef} className="ar-stage" />
      <canvas ref={labelRef} className="ar-labels" aria-hidden="true" />
      <div className="ar-cross" aria-hidden="true" />
      <header className="ar-top">
        <button type="button" className="ar-menu" aria-label="AR options" onClick={() => setSheet(sheet === 'menu' ? null : 'menu')}>
          <MenuIcon />
        </button>
        <h1 className="ar-title">Field Helper · AR view</h1>
        <div className="ar-gps" aria-label={`${accuracyText(gps?.accuracy ?? null)}. ${GPS_NOTE}`}>
          <TargetIcon />
          <span>{accuracyText(gps?.accuracy ?? null)}{rover.rl == null ? '' : ` · RL ${rover.rl.toFixed(2)}`}</span>
        </div>
      </header>
      <div className="ar-status">
        {badge ? (
          <button type="button" className="ar-badge" onClick={() => setSheet('menu')}>
            <CheckIcon />
            <span>{badge}</span>
          </button>
        ) : null}
        {autoLock && cal.autoAlign !== false && !autoPaused && !manualLocks(cal) ? (
          <div className="ar-badge">
            <CheckIcon />
            <span>Auto-aligned on {autoLock.label}</span>
            <button type="button" onClick={undoAuto}>Undo</button>
          </div>
        ) : null}
        <button type="button" className="ar-badge heading-source" onClick={live.openWizard}>
          <span>{trustTrimblePose(gps?.accuracy ?? null) && live.heading != null ? live.label : gps && (gps.accuracy ?? 99) > 0.3 ? 'Line-up · coarse fix' : live.label}</span>
        </button>
        {live.stale.stale ? (
          <button type="button" className="ar-badge" onClick={live.openWizard}>
            <span>{live.stale.reason === 'site' ? 'New site — calibrate' : 'Heading is old'}</span>
          </button>
        ) : null}
        {heading ? <p className="ar-heading-note">{heading}</p> : null}
        {cal.autoAlign !== false ? <p className="ar-compass-note">{autoNote}</p> : <p className="ar-compass-note">Auto-align is off.</p>}
        {!compass && !demo ? <p className="ar-compass-note">No compass. Use Aim here, or the heading slider.</p> : null}
        <p className="ar-approx">{GPS_NOTE}</p>
      </div>
      {message ? <p className="ar-toast" role="status">{message}</p> : null}
      {averaging ? (
        <div className="ar-sheet" role="dialog" aria-label="Averaging GPS">
          <div className="sheet-bar">
            <button type="button" className="back-arrow" data-back aria-label="Back" onClick={() => { averagingRef.current = null; setAveraging(null); }}>←</button>
            <button type="button" className="btn" data-close onClick={() => { averagingRef.current = null; setAveraging(null); }}>Close</button>
          </div>
          <div className="ar-count">
            <h2>Stay on {averaging.point.label}</h2>
            <strong>{left} s</strong>
            <p className="fine">{sampleCount} GPS samples. Hold still until the count finishes.</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                averagingRef.current = null;
                setAveraging(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {sheet === 'stand' || sheet === 'aim' || sheet === 'pair' ? (
        <PointSheet
          mode={sheet}
          query={query}
          points={points}
          user={user}
          onQuery={setQuery}
          onPick={choosePoint}
          onAdd={() => setSheet('mark')}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'mark' ? (
        <form
          className="ar-sheet stack"
          onSubmit={(event) => {
            event.preventDefault();
            addMark();
          }}
        >
          <h2>Survey mark</h2>
          <p className="fine">A peg or nail you can stand on. Easting and northing, local grid or MGA zone 56.</p>
          <label className="field">
            Name
            <input value={markName} onChange={(event) => setMarkName(event.target.value)} placeholder="Peg A" />
          </label>
          <label className="field">
            Easting
            <input inputMode="decimal" value={markE} onChange={(event) => setMarkE(event.target.value)} />
          </label>
          <label className="field">
            Northing
            <input inputMode="decimal" value={markN} onChange={(event) => setMarkN(event.target.value)} />
          </label>
          <button type="submit" className="btn primary">Save mark</button>
          <button type="button" className="btn" onClick={() => setSheet('stand')}>Back</button>
        </form>
      ) : null}
      {sheet === 'nudge' ? (
        <div className="ar-sheet stack">
          <h2>Nudge</h2>
          <p className="fine">Drag the picture until a pit you can see sits on its pin. The slider turns the view.</p>
          <label className="field">
            Heading {signed(cal.headingNudge)}°
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={cal.headingNudge}
              aria-label="Heading offset"
              onChange={(event) => setCal((current) => ({ ...current, headingNudge: Number(event.target.value) }))}
            />
          </label>
          <label className="field">
            Camera width {Math.round(cal.fovH)}°
            <input
              type="range"
              min={40}
              max={90}
              step={1}
              value={cal.fovH}
              aria-label="Horizontal field of view"
              onChange={(event) => setCal((current) => ({ ...current, fovH: Number(event.target.value) }))}
            />
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => setCal((current) => ({ ...current, nudgeE: 0, nudgeN: 0, headingNudge: 0 }))}
          >
            Reset nudge
          </button>
        </div>
      ) : null}
      {sheet === 'menu' ? (
        <div className="ar-sheet stack">
          <h2>Line-up</h2>
          <p className="fine">{GPS_NOTE} The pipes are the design, not a survey of what is in the ground.</p>
          <button
            type="button"
            className="btn"
            aria-pressed={cal.autoAlign !== false}
            onClick={() => {
              const turningOn = cal.autoAlign === false;
              if (turningOn) {
                pausedRef.current = false;
                setAutoPaused(false);
              }
              setCal((current) => ({ ...current, autoAlign: current.autoAlign === false }));
            }}
          >
            Auto-align {cal.autoAlign === false ? 'Off' : 'On'}
          </button>
          <p className="fine">
            Auto-align looks for a dark pit opening and a straight pipe in the trench. It is not a trained model. Glare, shade and a closed lid can fool it. A jump over 3 m or 15° waits until the same match holds.
          </p>
          <ReferenceList cal={cal} now={now} onClear={() => setCal((current) => clearLineUp(current))} />
          {cal.stand ? (
            <button type="button" className="btn" onClick={() => setSheet('pair')}>
              Stand on a second point
            </button>
          ) : null}
          <button type="button" className="btn" onClick={() => setSheet('mark')}>
            Add a survey mark
          </button>
          <button type="button" className="btn" onClick={() => setCal((current) => ({ ...current, nudgeE: 0, nudgeN: 0, headingNudge: 0 }))}>
            Reset nudge
          </button>
        </div>
      ) : null}
      <footer className="ar-bar">
        <button type="button" className="ar-tool primary" onClick={() => setSheet('stand')}>
          <PinIcon />
          I'm standing here
        </button>
        <button type="button" className="ar-tool" onClick={() => setSheet('aim')}>
          <AimIcon />
          Aim here
        </button>
        <button type="button" className={`ar-tool${sheet === 'nudge' ? ' on' : ''}`} aria-pressed={sheet === 'nudge'} onClick={() => setSheet(sheet === 'nudge' ? null : 'nudge')}>
          <HandIcon />
          Nudge
        </button>
        <button type="button" className="ar-tool" onClick={onClose}>
          <MapIcon />
          Map
        </button>
      </footer>
    </div>
  );
}

function PointSheet({
  mode,
  query,
  points,
  user,
  onQuery,
  onPick,
  onAdd,
  onClose,
}: {
  mode: 'stand' | 'aim' | 'pair';
  query: string;
  points: KnownPoint[];
  user: { e: number; n: number } | null;
  onQuery: (value: string) => void;
  onPick: (point: KnownPoint) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const title = mode === 'aim' ? 'Aim the crosshair, then tap the point' : mode === 'pair' ? 'Stand on the second point' : 'Tap the point you are standing on';
  return (
    <div className="ar-sheet stack" role="dialog" aria-label={title}>
      <div className="sheet-bar">
        <button type="button" className="back-arrow" data-back aria-label="Back" onClick={onClose}>←</button>
        <h2>{title}</h2>
        <button type="button" className="btn" data-close onClick={onClose}>Close</button>
      </div>
      <label className="field">
        Find a pit or mark
        <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="1/1J or peg" />
      </label>
      <div className="ar-points">
        {points.length === 0 ? <p className="fine">Nothing matches.</p> : null}
        {points.slice(0, 40).map((point) => {
          const metres = user ? Math.hypot(point.e - user.e, point.n - user.n) : null;
          return (
            <button key={point.id} type="button" className="btn" onClick={() => onPick(point)}>
              <span>
                <strong>{point.label}</strong>
                <span className="fine"> {point.detail}{metres == null ? '' : ` · ${metres < 10 ? metres.toFixed(1) : Math.round(metres)} m`}</span>
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" className="btn" onClick={onAdd}>Add a survey mark</button>
    </div>
  );
}

function ReferenceList({ cal, now, onClear }: { cal: ArCalibration; now: number; onClear: () => void }) {
  const rows = [
    cal.stand ? `Position ${cal.stand.label}, ±${cal.stand.accuracy.toFixed(1)} m, ${referenceAge(cal.stand.at, now)}` : '',
    cal.aim ? `Aim ${cal.aim.label}, ${referenceAge(cal.aim.at, now)}` : '',
    cal.pair ? `Second stand ${cal.pair.label}, ${referenceAge(cal.pair.at, now)}` : '',
  ].filter(Boolean);
  if (rows.length === 0) return <p className="fine">Not lined up yet. Stand on a pit you know.</p>;
  return (
    <div className="stack">
      {rows.map((row) => (
        <p key={row} className="fine">{row}</p>
      ))}
      <button type="button" className="btn" onClick={onClear}>Clear the line-up</button>
    </div>
  );
}

function paintBackdrop(canvas: HTMLCanvasElement | null, width: number, height: number, demo: ArDemo | null, image: HTMLImageElement | null) {
  if (!canvas || !demo || width < 2) return;
  fitCanvas(canvas, width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ratio = canvas.width / width;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  paintSiteBackdrop(ctx, width, height, image);
}

function grabCameraFrame(
  video: HTMLVideoElement | null,
  backdrop: HTMLCanvasElement | null,
  scratchRef: { current: HTMLCanvasElement | null },
): Frame | null {
  const scratch = scratchRef.current ?? document.createElement('canvas');
  scratchRef.current = scratch;
  const ctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  let source: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  if (video && video.readyState >= 2 && video.videoWidth > 0) {
    source = video;
    width = video.videoWidth;
    height = video.videoHeight;
  } else if (backdrop && backdrop.width > 2 && backdrop.height > 2) {
    source = backdrop;
    width = backdrop.width;
    height = backdrop.height;
  }
  if (!source || width < 2 || height < 2) return null;
  const targetW = 160;
  const targetH = Math.max(1, Math.round((height * targetW) / width));
  scratch.width = targetW;
  scratch.height = targetH;
  ctx.drawImage(source, 0, 0, targetW, targetH);
  const image = ctx.getImageData(0, 0, targetW, targetH);
  return { width: targetW, height: targetH, data: image.data };
}

function clampNudge(value: number): number {
  return Math.min(80, Math.max(-80, value));
}

function signed(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function TargetIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M5 12.5 9.2 17 19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M12 22s7-7.2 7-12a7 7 0 1 0-14 0c0 4.8 7 12 7 12z" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="10" r="2.2" fill="currentColor" />
    </svg>
  );
}

function AimIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function HandIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M8 11V6.5a1.5 1.5 0 0 1 3 0V11M11 10V5.5a1.5 1.5 0 0 1 3 0V11M14 10.5V7.5a1.5 1.5 0 0 1 3 0V13c0 4-2.2 7-6.2 7-3.2 0-5.3-2-5.8-4.2L4 12.2a1.4 1.4 0 0 1 2.4-1.4L8 13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MapIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M9 4.5 3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5l-6-2z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 4.5v13M15 6.5v13" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}
