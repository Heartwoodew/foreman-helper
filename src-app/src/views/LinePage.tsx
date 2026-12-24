import { lazy, Suspense, useMemo } from 'react';
import { describeLine, profileStations, UNKNOWN, type LineNode } from '../lib/lineview.ts';
import { locatedStructures } from '../lib/corrections.ts';
import { applySurvey } from '../lib/survey.ts';
import { useAppState } from '../state-context.tsx';

const SiteView3D = lazy(() => import('./SiteView3D.tsx').then((mod) => ({ default: mod.SiteView3D })));

export function LinePage({ lineId }: { lineId: string }) {
  const { state } = useAppState();
  const survey = useMemo(() => applySurvey(state.surveyEdits), [state.surveyEdits]);
  const located = useMemo(() => locatedStructures(survey.structures, state.surveyEdits.structures), [survey.structures, state.surveyEdits.structures]);
  const detail = useMemo(() => describeLine(survey, decodeURIComponent(lineId)), [survey, lineId]);
  if (!detail) {
    return (
      <div className="stack">
        <a className="back" href="#/project">
          Project
        </a>
        <h1>Line not on the sheets</h1>
        <p>There is no line {lineId} in the survey book.</p>
      </div>
    );
  }
  return (
    <div className="stack">
      <a className="back" href="#/project">
        Project
      </a>
      <header>
        <p className="kicker">{detail.network}</p>
        <h1>{detail.name}</h1>
      </header>
      <section className="card stack">
        <h2>Line</h2>
        <table className="line-table">
          <tbody>
            <Row label="Network" value={detail.network} />
            <Row label="Source sheet" value={detail.sources.length ? detail.sources.join(', ') : UNKNOWN} />
            <Row label="Diameter" value={joinNumbers(detail.segments.map((segment) => segment.diameter), 'mm')} />
            <Row label="Class / material" value={joinText(detail.segments.map((segment) => segment.material))} />
            <Row label="Grade" value={joinNumbers(detail.segments.map((segment) => segment.grade), '%')} />
            <Row label="Length on the sheet" value={sumKnown(detail.segments.map((segment) => segment.sheetLength), 'm')} />
          </tbody>
        </table>
      </section>
      <section className="stack">
        <h2>Long section</h2>
        <LongSection nodes={detail.nodes} />
      </section>
      <section className="stack">
        <h2>Run</h2>
        <Suspense fallback={<p className="fine">Loading the line in 3D…</p>}>
          <SiteView3D
            structures={located}
            pipes={survey.pipes}
            visible={() => true}
            layerKey={detail.id}
            activeIds={detail.segments.map((segment) => segment.id)}
            focusLine={detail.id}
          />
        </Suspense>
      </section>
      <section className="stack">
        <h2>Pits</h2>
        <div className="table-wrap">
          <table className="line-table">
            <thead>
              <tr>
                <th>Pit</th>
                <th>Type / size</th>
                <th>Chainage</th>
                <th>Invert</th>
                <th>Surface</th>
                <th>Depth</th>
                <th>Sheet</th>
              </tr>
            </thead>
            <tbody>
              {detail.nodes.map((node) => (
                <tr key={node.id}>
                  <td>{node.id}</td>
                  <td>{[node.type, node.size].filter(Boolean).join(' ') || UNKNOWN}</td>
                  <td>{metres(node.chainage)}</td>
                  <td>{invertText(node)}</td>
                  <td>{surfaceText(node)}</td>
                  <td>{metres(node.depth)}</td>
                  <td>{node.source || UNKNOWN}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="stack">
        <h2>Pipes</h2>
        <div className="table-wrap">
          <table className="line-table">
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th>Diameter</th>
                <th>Material</th>
                <th>Grade</th>
                <th>Length</th>
                <th>Sheet</th>
              </tr>
            </thead>
            <tbody>
              {detail.segments.map((segment) => (
                <tr key={segment.id}>
                  <td>{segment.from}</td>
                  <td>{segment.to}</td>
                  <td>{segment.diameter == null ? UNKNOWN : `${segment.diameter} mm`}</td>
                  <td>{segment.material || UNKNOWN}</td>
                  <td>{segment.grade == null ? UNKNOWN : `${segment.grade}%`}</td>
                  <td>{metres(segment.sheetLength)}</td>
                  <td>{segment.source || UNKNOWN}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="stack">
        <h2>Connections</h2>
        {detail.connections.length === 0 ? <p>No other line meets this run in the survey book.</p> : null}
        {detail.connections.map((link) => (
          <a key={`${link.pit}-${link.otherLine}-${link.otherPit}`} className="list-link" href={`#/project/line/${encodeURIComponent(link.otherLine)}`}>
            <strong>
              {link.pit} to {link.otherLine}
            </strong>
            <span className="fine">Meets {link.otherPit}</span>
          </a>
        ))}
      </section>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{value}</td>
    </tr>
  );
}

function metres(value: number | null): string {
  if (value == null) return UNKNOWN;
  return `${value.toFixed(3)} m`;
}

function invertText(node: LineNode): string {
  if (node.invert == null && node.invertOut == null) return UNKNOWN;
  if (node.invert != null && node.invertOut != null) return `${node.invert.toFixed(3)} in / ${node.invertOut.toFixed(3)} out`;
  return metres(node.invert);
}

function surfaceText(node: LineNode): string {
  if (node.existingSurface != null && node.designSurface != null) {
    return `ex ${node.existingSurface.toFixed(3)} / des ${node.designSurface.toFixed(3)}`;
  }
  return metres(node.surface);
}

function joinNumbers(values: (number | null)[], unit: string): string {
  const known = [...new Set(values.filter((value): value is number => value != null))];
  if (known.length === 0) return UNKNOWN;
  return known.map((value) => `${value} ${unit}`).join(', ');
}

function joinText(values: string[]): string {
  const known = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  return known.length ? known.join(', ') : UNKNOWN;
}

function sumKnown(values: (number | null)[], unit: string): string {
  if (values.every((value) => value == null)) return UNKNOWN;
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const missing = values.some((value) => value == null);
  return missing ? `${total.toFixed(1)} ${unit}, some lengths ${UNKNOWN.toLowerCase()}` : `${total.toFixed(1)} ${unit}`;
}

function LongSection({ nodes }: { nodes: LineNode[] }) {
  const stations = profileStations(nodes);
  const placed = stations.filter((station) => station.distance != null);
  const levels = stations.flatMap((station) => [station.invert, station.surface].filter((value): value is number => value != null));
  const width = Math.max(720, placed.length * 52);
  const height = 292;
  const pad = 78;
  if (placed.length < 2) {
    return <p className="fine">Not enough setout coordinates to draw this run. Pit levels are in the table.</p>;
  }
  const maxDistance = Math.max(...placed.map((station) => station.distance as number), 1);
  const minLevel = levels.length ? Math.min(...levels) - 0.5 : 0;
  const maxLevel = levels.length ? Math.max(...levels) + 0.5 : 1;
  const xOf = (distance: number) => pad + (distance / maxDistance) * (width - pad * 2);
  const yOf = (level: number) => pad + ((maxLevel - level) / (maxLevel - minLevel || 1)) * (height - pad * 2);
  const invertPoints = placed.filter((station) => station.invert != null);
  const surfacePoints = placed.filter((station) => station.surface != null);
  let lastX = -Infinity;
  let row = 0;
  const labels = placed.map((station) => {
    const x = xOf(station.distance as number);
    row = x - lastX < 34 ? 1 - row : 0;
    lastX = x;
    return { station, x, y: pad - 12 - row * 16 };
  });
  return (
    <figure className="card long-section-card">
      <svg className="long-section" viewBox={`0 0 ${width} ${height}`} style={{ minWidth: width }} role="img" aria-label="Long section of the run">
        <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} className="profile-axis" />
        {surfacePoints.length > 1 ? <polyline className="profile-surface" points={surfacePoints.map((station) => `${xOf(station.distance as number)},${yOf(station.surface as number)}`).join(' ')} /> : null}
        {invertPoints.length > 1 ? <polyline className="profile-invert" points={invertPoints.map((station) => `${xOf(station.distance as number)},${yOf(station.invert as number)}`).join(' ')} /> : null}
        {labels.map(({ station, x, y }) => (
          <g key={station.id}>
            <line x1={x} y1={pad} x2={x} y2={height - pad} className="profile-pit" />
            <text
              x={x}
              y={y}
              textAnchor="end"
              className="profile-label"
              transform={`rotate(-42 ${x} ${y})`}
            >
              {station.id}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="fine">
        {levels.length === 0
          ? 'Pit spacing from the setout. Surface and invert were not read.'
          : 'Surface above, pipe invert below.'}
      </figcaption>
    </figure>
  );
}
