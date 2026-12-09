import { useState } from 'react';
import {
  arcosPits,
  buildingPads,
  controlStrings,
  designSamples,
  jointLegend,
  pavingRuns,
  retainingWalls,
  stormwaterGaps,
  type ControlString,
} from '../lib/arcos.ts';

export const ARCOS_LAYERS = [
  { id: 'control', label: 'Control lines' },
  { id: 'design', label: 'Design surface' },
  { id: 'cutfill', label: 'Cut and fill' },
  { id: 'paving', label: 'Paving' },
  { id: 'joints', label: 'Joints' },
  { id: 'walls', label: 'Retaining walls' },
  { id: 'pads', label: 'Building pads' },
  { id: 'gaps', label: 'Stormwater gaps' },
] as const;

export type ArcosLayerId = (typeof ARCOS_LAYERS)[number]['id'];

function on(layers: Record<string, boolean>, id: ArcosLayerId): boolean {
  return layers[id] === true;
}

export function ArcosSvg({ layers, onString }: { layers: Record<string, boolean>; onString?: (id: string) => void }) {
  const strings = controlStrings();
  return (
    <g className="arcos">
      {on(layers, 'paving')
        ? pavingRuns().map((run) => (
            <polyline
              key={run.id}
              points={run.points.map((point) => `${point.e},${-point.n}`).join(' ')}
              className={run.kind === 'driveway' ? 'arcos-drive' : 'arcos-asphalt'}
            />
          ))
        : null}
      {on(layers, 'cutfill')
        ? designSamples().map((sample, index) => (
            <circle key={`${sample.id}-${sample.chainage}-${index}`} cx={sample.e} cy={-sample.n} r={1.6} className={sample.cutFill != null && sample.cutFill < 0 ? 'arcos-cut' : 'arcos-fill'} />
          ))
        : null}
      {on(layers, 'design')
        ? strings.map((line) => <DesignLine key={line.id} line={line} />)
        : null}
      {on(layers, 'walls')
        ? retainingWalls().map((wall) => (
            <g key={wall.name}>
              <polyline points={wall.points.map((point) => `${point.e},${-point.n}`).join(' ')} className="arcos-wall" />
              <text x={wall.points[0]!.e} y={-wall.points[0]!.n} className="arcos-tag">
                Inferred
              </text>
            </g>
          ))
        : null}
      {on(layers, 'pads')
        ? buildingPads().map((pad) => (
            <g key={pad.id}>
              <rect x={pad.e} y={-(pad.n + pad.h)} width={pad.w} height={pad.h} className={pad.note ? 'arcos-pad excluded' : 'arcos-pad'} />
              <text x={pad.e + 2} y={-(pad.n + pad.h - 4)} className="arcos-tag">
                {pad.name} FFL {pad.ffl?.toFixed(2)}
                {pad.note ? ' · excluded' : ''}
              </text>
            </g>
          ))
        : null}
      {on(layers, 'control')
        ? strings.map((line) => (
            <g key={line.id}>
              <polyline
                points={line.points.map((point) => `${point.e},${-point.n}`).join(' ')}
                className="arcos-hit"
                onPointerUp={(event) => {
                  event.stopPropagation();
                  onString?.(line.id);
                }}
              />
              <polyline points={line.points.map((point) => `${point.e},${-point.n}`).join(' ')} className="arcos-mc" />
              <text x={line.points[0]?.e} y={-(line.points[0]?.n ?? 0)} className="arcos-tag">
                {line.id}
              </text>
              {line.points
                .filter((point) => point.chainage % 40 < 0.2 || point.rl != null && point.chainage % 20 < 0.2)
                .map((point) => (
                  <g key={`${line.id}-${point.chainage}`}>
                    <circle cx={point.e} cy={-point.n} r={0.8} className="arcos-tick" />
                    <text x={point.e + 1.2} y={-point.n} className="arcos-tag">
                      {point.chainage.toFixed(0)}
                      {point.rl != null ? ` RL ${point.rl.toFixed(2)}` : ''}
                    </text>
                  </g>
                ))}
            </g>
          ))
        : null}
      {on(layers, 'gaps')
        ? stormwaterGaps()
            .filter((gap) => gap.points.length > 0)
            .map((gap) => (
              <g key={gap.id}>
                <circle cx={gap.points[0]!.e} cy={-gap.points[0]!.n} r={2.2} className="arcos-gap" />
                <text x={gap.points[0]!.e + 2} y={-gap.points[0]!.n} className="arcos-tag">
                  {gap.id} approximate
                </text>
              </g>
            ))
        : null}
      {on(layers, 'gaps')
        ? arcosPits().map((pit) => (
            <circle key={pit.id} cx={pit.e} cy={-pit.n} r={1.1} className="arcos-approx" />
          ))
        : null}
    </g>
  );
}

function DesignLine({ line }: { line: ControlString }) {
  const samples = designSamples().filter((sample) => sample.id === line.id);
  if (samples.length < 2) return null;
  return <polyline points={samples.map((sample) => `${sample.e},${-sample.n}`).join(' ')} className="arcos-design" />;
}

export function ArcosReadout({ stringId, onClose }: { stringId: string; onClose: () => void }) {
  const line = controlStrings().find((item) => item.id === stringId);
  if (!line) return null;
  return (
    <section className="card stack">
      <div className="row">
        <h2>{line.id} setout</h2>
        <button type="button" className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="fine">{line.sheet}. Heights left blank on the sheet stay blank.</p>
      <div className="table-wrap">
        <table className="line-table">
          <thead>
            <tr>
              <th>Ch</th>
              <th>E</th>
              <th>N</th>
              <th>RL</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {line.points.map((point) => (
              <tr key={point.chainage}>
                <td>{point.chainage.toFixed(1)}</td>
                <td>{point.e.toFixed(3)}</td>
                <td>{point.n.toFixed(3)}</td>
                <td>{point.rl == null ? '—' : point.rl.toFixed(3)}</td>
                <td>{point.confidence === 'clear' ? '' : point.confidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ArcosNotes({ layers }: { layers: Record<string, boolean> }) {
  const [open, setOpen] = useState(false);
  if (!Object.values(layers).some(Boolean)) return null;
  return (
    <section className="card stack">
      {on(layers, 'joints') ? (
        <div>
          <h2>Joints</h2>
          <p className="fine">The joint grid was not digitised. This is the legend only.</p>
          <ul>
            {jointLegend().map((joint) => (
              <li key={joint.code}>
                <strong>{joint.code}</strong> {joint.name}
                {joint.spacing ? ` · ${joint.spacing}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {on(layers, 'walls') ? <p className="fine">Retaining-wall lines and levels are inferred. RW01 and RW02 are on the C-260 series, which is not in this set.</p> : null}
      {on(layers, 'design') ? <p className="fine">The design layer is the MC centreline from the long sections, not a full ground model.</p> : null}
      {on(layers, 'cutfill') ? <p className="fine">Cut is orange and fill is blue. The value is design minus existing on the centreline.</p> : null}
      {on(layers, 'gaps') ? (
        <div>
          <button type="button" className="btn small" onClick={() => setOpen((value) => !value)}>
            {open ? 'Hide' : 'Show'} stormwater confidence
          </button>
          {open ? (
            <ul>
              {stormwaterGaps().map((gap) => (
                <li key={gap.id}>
                  <strong>{gap.id}</strong> {gap.status === 'approximate' ? 'Approximate' : gap.status === 'unconfirmed' ? 'Unconfirmed' : 'Needs C-4xx plans'}. {gap.detail}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
