import { useState } from 'react';
import { FIRST_WEEK, YOU_WILL_NEED } from '../content/guide.ts';
import { searchContent } from '../content/search.ts';
import { expiryAlertCount } from '../lib/contractors.ts';
import { crewAlertCount } from '../lib/crew.ts';
import { brisbaneIso, brisbaneLong } from '../lib/dates.ts';
import { projectLabel, projectSite } from '../lib/projects.ts';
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
  const today = brisbaneIso();
  const contractorAlerts = expiryAlertCount(state.contractors, today);
  const crewAlerts = crewAlertCount(state.crew, today);

  return (
    <div className="stack">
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
        Today’s log
      </a>
      <div className="grid-2">
        <a className="btn block" href="#/logs/diary/photo">
          Add photo
        </a>
        <a className="btn block" href="#/logs/diary/work">
          Mark work
        </a>
      </div>
      <a className="list-link" href="#/project">
        <strong>Project</strong>
        <span className="fine">{label}. Map, pits and daily logs.</span>
      </a>

      <WeatherCard site={projectSite(project)} />
      <details className="tuck">
        <summary>Rain radar</summary>
        <RadarMap />
      </details>

      <a className={contractorAlerts > 0 ? 'list-link' : 'list-link'} href="#/contractors">
        <strong>
          Contractors
          {contractorAlerts > 0 ? (
            <span className="pill due"> {contractorAlerts} to check</span>
          ) : null}
        </strong>
        <span className="fine">Subbies, licences, insurance and jobs.</span>
      </a>
      <a className="list-link" href="#/crew">
        <strong>
          Crew
          {crewAlerts > 0 ? <span className="pill due"> {crewAlerts} to check</span> : null}
        </strong>
        <span className="fine">Tickets, emergency contacts and hours on the job.</span>
      </a>

      <div className="field">
        <label htmlFor="global-search">Search the guide, glossary and calculators</label>
        <input
          id="global-search"
          value={query}
          placeholder="Try invert, Hilf, MSIC, lime"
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

      <a className="card" href="#/first-week">
        <strong>First week as foreman</strong>
        <p>
          {done} of {FIRST_WEEK.length} done. Drawings, plans, tickets and a walk of the site before anyone digs.
        </p>
        <div className="progress" aria-hidden="true">
          <span style={{ width: `${(done / FIRST_WEEK.length) * 100}%` }} />
        </div>
      </a>

      <details className="tuck">
        <summary>More tools</summary>
        <div className="stack">
          <a className="list-link" href="#/logs/prestart">
            <strong>Today’s prestart</strong>
            <span className="fine">Tick it off and keep a note.</span>
          </a>
          <a className="list-link" href="#/calcs">
            <strong>Calculators</strong>
            <span className="fine">Grade, trench, lime, compaction.</span>
          </a>
          <a className="list-link" href="#/toolbox">
            <strong>Toolbox talk</strong>
            <span className="fine">A five-minute topic for the crew.</span>
          </a>
          <a className="list-link" href="#/logs">
            <strong>All logs</strong>
            <span className="fine">Export, print and email.</span>
          </a>
        </div>
      </details>

      <section className="card">
        <h2>You’ll need</h2>
        <ul>
          {YOU_WILL_NEED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Five topics</h2>
        <div className="stack">
          <a className="list-link" href="#/guide/dewatering"><strong>Dewatering</strong><span className="fine">Pumps, settlement and the only legal outlet.</span></a>
          <a className="list-link" href="#/guide/ass"><strong>Acid sulfate</strong><span className="fine">PASS, lime rates and laboratory verification.</span></a>
          <a className="list-link" href="#/guide/pipes"><strong>Pipes and pits</strong><span className="fine">Grade, bedding, joints and CCTV.</span></a>
          <a className="list-link" href="#/guide/qa"><strong>QA records</strong><span className="fine">Hold points, lots, Hilf and density ratio.</span></a>
          <a className="list-link" href="#/guide/traffic"><strong>Traffic</strong><span className="fine">TMP, TGS, the pad and the port.</span></a>
        </div>
      </section>
    </div>
  );
}
