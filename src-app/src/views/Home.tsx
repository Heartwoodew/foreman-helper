import { useState } from 'react';
import { FIRST_WEEK } from '../content/guide.ts';
import { searchContent } from '../content/search.ts';
import { brisbaneLong } from '../lib/dates.ts';
import { GREENBANK_PROJECT_ID, projectLabel, projectSite } from '../lib/projects.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { RadarMap } from './RadarMap.tsx';
import { WeatherCard } from './WeatherCard.tsx';

export function Home() {
  const { state } = useAppState();
  const { project } = useCurrentProject();
  const label = projectLabel(project);
  const place = project.place.trim();
  const [query, setQuery] = useState('');
  const hits = searchContent(query);
  const done = FIRST_WEEK.filter((item) => state.firstWeek[item.id]).length;
  const firstName = state.settings.name.split(' ')[0] || state.settings.name;

  const art = import.meta.env.BASE_URL;
  return (
    <div className="stack">
      <img className="home-hero" src={`${art}ui/home-header-1600x500.webp`} alt="" />
      <div className="field">
        <label htmlFor="global-search">Search</label>
        <input
          id="global-search"
          value={query}
          placeholder="Guide, calculators, contractors, crew"
          onChange={(event) => setQuery(event.target.value)}
          inputMode="search"
        />
      </div>
      {query.trim() ? (
        <div className="stack">
          {hits.length === 0 ? <p>Nothing matches that. Try a spec name, a term, or a calculator.</p> : null}
          {hits.map((hit) => (
            <a key={`${hit.href}-${hit.title}`} className="search-hit" href={hit.href}>
              <span className="pill">{hit.kind}</span>
              <strong>{hit.title}</strong>
              <span className="fine">{hit.snippet}</span>
            </a>
          ))}
        </div>
      ) : null}
      <div>
        <p className="kicker">{brisbaneLong()}</p>
        <h1>On site, {firstName}</h1>
        <p>
          {label}
          {place ? `, ${place}` : ''}. Levels, lime, pipes, tests and the day’s records stay on this phone after the first load,
          with or without signal.
        </p>
      </div>

      <a className="btn primary block" href="#/logs/diary/today">
        <img className="action-icon" src={`${art}ui/icons/todays-log-192.png`} alt="" width={40} height={40} />
        Today’s log
      </a>
      <div className="grid-2">
        <a className="btn block" href="#/logs/diary/photo">
          <img className="action-icon" src={`${art}ui/icons/add-photo-192.png`} alt="" width={40} height={40} />
          Add photo
        </a>
        <a className="btn block" href="#/logs/diary/work">
          <img className="action-icon" src={`${art}ui/icons/mark-work-192.png`} alt="" width={40} height={40} />
          Mark work
        </a>
      </div>
      <a className="list-link" href="#/project">
        <strong>Project</strong>
        <span className="fine">{label}. Map, pits and daily logs.</span>
      </a>
      {project.id === GREENBANK_PROJECT_ID ? (
        <a className="card" href="#/project/3d">
          <strong>3D site map</strong>
          <p>Teviot Road in the live model. Orbit the pads, open a pit, and fly to the rover.</p>
        </a>
      ) : null}

      <WeatherCard site={projectSite(project)} />
      <details className="tuck">
        <summary>Rain radar</summary>
        <RadarMap />
      </details>

      <a className="card" href="#/first-week">
        <strong>First week as foreman</strong>
        <p>
          {done} of {FIRST_WEEK.length} done. Drawings, plans, tickets and a walk of the site before anyone digs.
        </p>
        <div className="progress" aria-hidden="true">
          <span style={{ width: `${(done / FIRST_WEEK.length) * 100}%` }} />
        </div>
      </a>
    </div>
  );
}
