import { useState } from 'react';
import { parsePlaceSearch, searchUrl, type PlaceHit } from '../lib/weather.ts';
import { projectLabel, writeDeviceProjectId, type Project } from '../lib/projects.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { MergeProject } from './MergeProject.tsx';

function blankProject(): Project {
  return {
    id: '',
    name: '',
    client: 'Civcorp',
    place: '',
    number: '',
    reportTo: '',
    archived: false,
    latitude: null,
    longitude: null,
  };
}

export function ProjectSwitch() {
  const { state } = useAppState();
  const { project, select } = useCurrentProject();
  const active = state.projects.filter((item) => !item.archived);
  const archived = state.projects.filter((item) => item.archived);
  return (
    <div className="stack">
      <div className="field">
        <label htmlFor="project-switch">Project</label>
        <select id="project-switch" value={project.id} onChange={(event) => select(event.target.value)}>
          {active.map((item) => (
            <option key={item.id} value={item.id}>
              {projectLabel(item)}
            </option>
          ))}
          {archived.length > 0 ? (
            <optgroup label="Archived">
              {archived.map((item) => (
                <option key={item.id} value={item.id}>
                  {projectLabel(item)}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </div>
      <a className="btn small" href="#/projects">
        Add or edit projects
      </a>
    </div>
  );
}

export function Projects({ id }: { id: string | null }) {
  if (id) return <ProjectForm id={id} />;
  return <ProjectList />;
}

function ProjectList() {
  const { state } = useAppState();
  const { project, select } = useCurrentProject();
  const active = state.projects.filter((item) => !item.archived);
  const archived = state.projects.filter((item) => item.archived);

  function chooseProject(next: string) {
    select(next);
    window.location.hash = '#/';
  }

  return (
    <div className="stack">
      <a className="back" href="#/">
        Home
      </a>
      <div>
        <p className="kicker">Sites</p>
        <h1>Projects</h1>
        <p>The header, the daily logs and the forecast follow the project on this phone. Archived projects stay here, with their records.</p>
      </div>
      <a className="btn primary" href="#/projects/new">
        Add project
      </a>
      {active.map((item) => (
        <ProjectRow key={item.id} project={item} current={item.id === project.id} onUse={() => chooseProject(item.id)} />
      ))}
      {archived.length > 0 ? (
        <div className="stack">
          <h2>Archived</h2>
          {archived.map((item) => (
            <ProjectRow key={item.id} project={item} current={item.id === project.id} onUse={() => chooseProject(item.id)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ProjectRow({ project, current, onUse }: { project: Project; current: boolean; onUse: () => void }) {
  return (
    <article className="card stack">
      <div>
        <strong>{projectLabel(project)}</strong>
        {project.number ? <span className="fine"> No. {project.number}</span> : null}
        {project.archived ? <span className="pill"> Archived</span> : null}
        {current ? <span className="pill"> Current</span> : null}
        {project.place ? <p className="fine">{project.place}</p> : <p className="fine">No site address yet.</p>}
      </div>
      <div className="row">
        {current ? (
          <span className="fine">Showing this project</span>
        ) : (
          <button type="button" className="btn small primary" onClick={onUse}>
            Use this project
          </button>
        )}
        <a className="btn small" href={`#/projects/${project.id}`}>
          Edit
        </a>
      </div>
    </article>
  );
}

function ProjectForm({ id }: { id: string }) {
  const { state, update } = useAppState();
  const existing = id === 'new' ? null : state.projects.find((item) => item.id === id);
  if (id !== 'new' && !existing) {
    return (
      <div className="stack">
        <a className="back" href="#/projects">
          Projects
        </a>
        <h1>Project not on this phone</h1>
        <p>That project is not in the records stored here.</p>
      </div>
    );
  }
  return <ProjectEditor key={existing?.id ?? 'new'} initial={existing ?? blankProject()} fresh={!existing} update={update} />;
}

function ProjectEditor({
  initial,
  fresh,
  update,
}: {
  initial: Project;
  fresh: boolean;
  update: ReturnType<typeof useAppState>['update'];
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const [query, setQuery] = useState(initial.place);
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [busy, setBusy] = useState(false);

  function save(event: { preventDefault: () => void }) {
    event.preventDefault();
    const name = draft.name.trim();
    const client = draft.client.trim();
    if (!name) {
      setError('A project name is required.');
      return;
    }
    if (!client) {
      setError('A client or employer is required.');
      return;
    }
    const place = draft.place.trim();
    const next: Project = {
      ...draft,
      id: fresh ? crypto.randomUUID() : initial.id,
      name,
      client,
      place,
      number: draft.number.trim(),
      reportTo: draft.reportTo.trim().slice(0, 120),
      latitude: place ? draft.latitude : null,
      longitude: place ? draft.longitude : null,
    };
    update((prev) => {
      const projects = prev.projects.some((item) => item.id === next.id)
        ? prev.projects.map((item) => (item.id === next.id ? next : item))
        : [...prev.projects, next];
      return { ...prev, projects, currentProjectId: fresh ? next.id : prev.currentProjectId };
    });
    if (fresh) writeDeviceProjectId(next.id);
    window.location.hash = '#/projects';
  }

  function setArchived(archived: boolean) {
    const next = { ...draft, archived };
    update((prev) => ({
      ...prev,
      projects: prev.projects.map((item) => (item.id === initial.id ? { ...item, archived } : item)),
    }));
    setDraft(next);
  }

  async function findPlace(event: { preventDefault: () => void }) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) {
      setHits([]);
      setError('Type at least two letters of the suburb or town.');
      return;
    }
    if (!navigator.onLine) {
      setError('No signal, so the place search cannot run. The address is still saved.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(searchUrl(term), { cache: 'no-store' });
      if (!response.ok) throw new Error('search');
      const found = parsePlaceSearch(await response.json());
      setHits(found);
      if (found.length === 0) setError('No Australian suburb or town matches that. You can still save the address as typed.');
    } catch {
      setHits([]);
      setError('Place search did not respond. You can still save the address as typed.');
    } finally {
      setBusy(false);
    }
  }

  function choosePlace(hit: PlaceHit) {
    setDraft((prev) => ({ ...prev, place: hit.label, latitude: hit.latitude, longitude: hit.longitude }));
    setQuery(hit.label);
    setHits([]);
    setError('');
  }

  return (
    <form className="stack" onSubmit={save}>
      <a className="back" href="#/projects">
        Projects
      </a>
      <div>
        <p className="kicker">{fresh ? 'New site' : 'Site'}</p>
        <h1>{fresh ? 'Add project' : 'Edit project'}</h1>
      </div>
      <div className="field">
        <label htmlFor="project-name">Project name</label>
        <input
          id="project-name"
          value={draft.name}
          placeholder="Greenbank Commercial Precinct"
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="project-client">Client or employer</label>
        <input
          id="project-client"
          value={draft.client}
          placeholder="Civcorp"
          onChange={(event) => setDraft({ ...draft, client: event.target.value })}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="project-place">Site address or place</label>
        <input
          id="project-place"
          value={draft.place}
          placeholder="142 Teviot Rd, Greenbank"
          onChange={(event) => setDraft({ ...draft, place: event.target.value, latitude: null, longitude: null })}
        />
        <p className="hint">Optional. When it is set, the forecast and rain radar start there.</p>
      </div>
      <div className="field">
        <label htmlFor="project-search">Find the suburb for the forecast</label>
        <input
          id="project-search"
          value={query}
          placeholder="Greenbank, Yatala"
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
      </div>
      <button type="button" className="btn" disabled={busy} onClick={(event) => void findPlace(event)}>
        {busy ? 'Searching…' : 'Find place'}
      </button>
      {hits.length > 0 ? (
        <div className="stack">
          {hits.map((hit) => (
            <button key={`${hit.id}-${hit.latitude}`} type="button" className="list-link" onClick={() => choosePlace(hit)}>
              <strong>{hit.label}</strong>
            </button>
          ))}
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="project-number">Project number</label>
        <input
          id="project-number"
          value={draft.number}
          placeholder="Optional"
          onChange={(event) => setDraft({ ...draft, number: event.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="project-email">Log email</label>
        <input
          id="project-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={draft.reportTo}
          placeholder="Optional"
          onChange={(event) => setDraft({ ...draft, reportTo: event.target.value })}
        />
        <p className="hint">Optional. Daily and weekly drafts are addressed here. Leave it blank and the mail app asks for the address. The draft waits for you to send it.</p>
      </div>
      {error ? <p className="callout warn">{error}</p> : null}
      <button type="submit" className="btn primary block">
        Save project
      </button>
      {!fresh ? <MergeProject sourceId={initial.id} /> : null}
      {!fresh ? (
        <button
          type="button"
          className="btn block"
          onClick={() => {
            const message = draft.archived
              ? `Put ${projectLabel(draft)} back with the current sites?`
              : `Archive ${projectLabel(draft)}? Its diary and logs stay on this phone. You can still open them from the archived list.`;
            if (!window.confirm(message)) return;
            setArchived(!draft.archived);
          }}
        >
          {draft.archived ? 'Restore project' : 'Archive project'}
        </button>
      ) : null}
    </form>
  );
}
