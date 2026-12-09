import { useEffect, useRef, useState } from 'react';
import {
  LARGE_NUDGE_M,
  NUDGE_STEPS_M,
  REPEAT_FIRST_MS,
  REPEAT_START_MS,
  offsetSummary,
  repeatDelay,
  rotateStepFor,
  type OverlayOffset,
} from '../lib/align.ts';

const ARROWS = [
  { id: 'north', label: 'North', glyph: '↑', east: 0, north: 1, place: 'n' },
  { id: 'west', label: 'West', glyph: '←', east: -1, north: 0, place: 'w' },
  { id: 'east', label: 'East', glyph: '→', east: 1, north: 0, place: 'e' },
  { id: 'south', label: 'South', glyph: '↓', east: 0, north: -1, place: 's' },
] as const;

export function AlignPad({
  offset,
  onNudge,
  onRotate,
  onScale,
  onReset,
}: {
  offset: OverlayOffset;
  onNudge: (east: number, north: number) => void;
  onRotate: (degrees: number) => void;
  onScale: (factor: number) => void;
  onReset: () => void;
}) {
  const [step, setStep] = useState<number>(1);
  const stepRef = useRef(step);
  const nudgeRef = useRef(onNudge);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    stepRef.current = step;
    nudgeRef.current = onNudge;
  });

  useEffect(() => () => stopRef.current?.(), []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      const dir = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
      if (!dir) return;
      event.preventDefault();
      const metres = event.shiftKey ? LARGE_NUDGE_M : stepRef.current;
      nudgeRef.current(dir[0] * metres, dir[1] * metres);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function hold(east: number, north: number, event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    stopRef.current?.();
    const fire = () => nudgeRef.current(east * stepRef.current, north * stepRef.current);
    fire();
    let delay = REPEAT_FIRST_MS;
    let timer = window.setTimeout(function tick() {
      fire();
      delay = repeatDelay(delay);
      timer = window.setTimeout(tick, delay);
    }, REPEAT_START_MS);
    const stop = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      stopRef.current = null;
    };
    stopRef.current = stop;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The window pointerup listener still stops the repeat.
    }
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  const turn = rotateStepFor(step);

  return (
    <div className="stack align-pad">
      <p className="fine">Drag the plan, or use the arrows. Hold an arrow and it speeds up. Arrow keys move it, and Shift jumps {LARGE_NUDGE_M} m.</p>
      <div className="row">
        <p className="align-readout">Offset {offsetSummary(offset)}</p>
        <button type="button" className="btn small" onClick={onReset}>
          Reset
        </button>
      </div>
      <div className="wrap-bar" role="group" aria-label="Step size">
        {NUDGE_STEPS_M.map((metres) => (
          <button
            key={metres}
            type="button"
            className={`btn small ${step === metres ? 'primary' : ''}`}
            aria-pressed={step === metres}
            onClick={() => setStep(metres)}
          >
            {metres} m
          </button>
        ))}
      </div>
      <div className="align-cross" role="group" aria-label="Move the overlay">
        {ARROWS.map((arrow) => (
          <button
            key={arrow.id}
            type="button"
            className={`btn align-${arrow.place}`}
            aria-label={`Move ${arrow.label} ${step} metres`}
            onPointerDown={(event) => hold(arrow.east, arrow.north, event)}
            onContextMenu={(event) => event.preventDefault()}
          >
            {arrow.glyph}
          </button>
        ))}
        <span className="align-step">{step} m</span>
      </div>
      <div className="wrap-bar">
        <button type="button" className="btn small" onClick={() => onRotate(-turn)}>
          Turn left {turn}°
        </button>
        <button type="button" className="btn small" onClick={() => onRotate(turn)}>
          Turn right {turn}°
        </button>
        <button type="button" className="btn small" onClick={() => onScale(1.05)}>
          Larger
        </button>
        <button type="button" className="btn small" onClick={() => onScale(0.95)}>
          Smaller
        </button>
      </div>
    </div>
  );
}
