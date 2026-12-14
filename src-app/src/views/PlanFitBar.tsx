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
    <div className="plan-fit stack">
      {fits.map((fit) => {
        const saved = accepted[fit.drawing];
        const shifts = flaggedAfterFit(fit);
        return (
          <section key={fit.drawing} className="card stack">
            <h2>Plan fit · {fit.drawing}</h2>
            <p className="fine">
              Photos tagged to a pit, and the tower-tied 1/1J and 2/1J positions, are the control. Phone GPS is about 3–5 m, so a fit waits for at least two points and weighs each one by its accuracy. Survey numbers stay in the book. Accept keeps this fit as its own layer. Reset drops it.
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
            {fit.ready ? (
              <details className="tuck">
                <summary>Flagged pits, before and after</summary>
                <div className="stack">
                  {shifts.map((shift) => (
                    <p key={shift.id} className="fine">
                      <strong>{shift.id}</strong> {shift.metres.toFixed(1)} m → {shift.after.toFixed(1)} m
                    </p>
                  ))}
                </div>
              </details>
            ) : null}
            <div className="row">
              <button type="button" className="btn small" onClick={onToggleGhosts}>
                {showGhosts ? 'Hide preview' : 'Show preview'}
              </button>
              {fit.ready && fit.transform ? (
                <button type="button" className="btn small primary" onClick={() => onAccept(fit.drawing, fit.transform as PlanTransform)}>
                  {saved ? 'Accept again' : 'Accept fit'}
                </button>
              ) : null}
              {saved ? (
                <button type="button" className="btn small" onClick={() => onReset(fit.drawing)}>
                  Reset fit
                </button>
              ) : null}
            </div>
            <p className="fine">{showGhosts ? (saved ? 'Dashed marks are the positions before this fit.' : 'Dashed marks are the fitted positions. Solid pits are drawn as they are now.') : 'Preview is hidden.'}</p>
          </section>
        );
      })}
    </div>
  );
}
