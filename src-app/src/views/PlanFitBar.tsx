import { flaggedAfterFit, type DrawingFit } from '../lib/geofit.ts';
import type { PlanTransform } from '../lib/state.ts';

export function PlanFitBar({
  fits,
  accepted,
  showGhosts,
  onToggleGhosts,
  onAccept,
  onReset,
}: {
  fits: DrawingFit[];
  accepted: Record<string, PlanTransform>;
  showGhosts: boolean;
  onToggleGhosts: () => void;
  onAccept: (drawing: string, transform: PlanTransform) => void;
  onReset: (drawing: string) => void;
}) {
  if (fits.length === 0) return null;
  return (
    <div className="plan-fit">
      {fits.map((fit) => {
        const saved = accepted[fit.drawing];
        const shifts = flaggedAfterFit(fit);
        return (
          <div key={fit.drawing} className="plan-fit-bar">
            <strong>Plan fit</strong>
            <details>
              <summary>Info</summary>
              <p>
                Photos tagged to a pit, and the tower-tied 1/1J and 2/1J positions, are the control. Phone GPS is about 3–5 m, so a fit waits for at least two points. Accept keeps this fit. Reset drops it. Survey numbers stay in the book.
              </p>
              <p>{fit.note}</p>
              <ul className="fit-points">
                {fit.points.map((point) => (
                  <li key={point.id}>
                    <strong>{point.pitId}</strong> {point.kind === 'field' ? 'field' : 'photo'}
                    {Number.isFinite(point.residual) ? ` · ${point.residual.toFixed(1)} m` : ''}
                    {point.outlier ? ' · outlier' : point.used ? ' · used' : ''}
                  </li>
                ))}
              </ul>
              {fit.ready ? shifts.map((shift) => (
                <p key={shift.id}>
                  <strong>{shift.id}</strong> {shift.metres.toFixed(1)} m → {shift.after.toFixed(1)} m
                </p>
              )) : null}
            </details>
            <button type="button" onClick={onToggleGhosts}>{showGhosts ? 'Hide' : 'Preview'}</button>
            {fit.ready && fit.transform ? (
              <button type="button" className="primary" onClick={() => onAccept(fit.drawing, fit.transform as PlanTransform)}>
                {saved ? 'Accept' : 'Accept'}
              </button>
            ) : null}
            {saved ? <button type="button" onClick={() => onReset(fit.drawing)}>Reset</button> : null}
          </div>
        );
      })}
    </div>
  );
}
