import { useEffect, useState } from 'react';
import { Icon } from './components/ui.tsx';
import { geocodeSite, pinProjectWeather, projectLabel, projectSite } from './lib/projects.ts';
import { parseHash, routeKey, tabFor, type Route, type TabId } from './router.ts';
import { useAppState } from './state-context.tsx';
import { useCurrentProject } from './use-project.ts';
import { Calcs } from './views/Calcs.tsx';
import { Account } from './views/Account.tsx';
import { Contractors } from './views/Contractors.tsx';
import { Crew } from './views/Crew.tsx';
import { About, Backup, Examples, FirstWeek, HoldPoints, Hours, MoreHome, Toolbox, Units } from './views/Extras.tsx';
import { Guide } from './views/Guide.tsx';
import { Home } from './views/Home.tsx';
import { Logs } from './views/Logs.tsx';
import { ProjectHome } from './views/ProjectHome.tsx';
import { Projects } from './views/Projects.tsx';
import { Quiz } from './views/Quiz.tsx';

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const key = routeKey(route);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);
  return route;
}

function OnlineFlag() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  if (online) return null;
  return <p className="offline no-print">No signal. Records and calculators on this phone still work.</p>;
}

const TABS: { id: TabId; href: string; label: string }[] = [
  { id: 'home', href: '#/', label: 'Home' },
  { id: 'guide', href: '#/guide', label: 'Guide' },
  { id: 'calcs', href: '#/calcs', label: 'Calcs' },
  { id: 'logs', href: '#/logs', label: 'Logs' },
  { id: 'more', href: '#/more', label: 'More' },
];

function ProjectSiteSync() {
  const { update } = useAppState();
  const { project } = useCurrentProject();
  const { id, place, latitude, longitude } = project;
  const site = projectSite(project);
  const siteStamp = site ? `${id}|${site.name}|${site.latitude}|${site.longitude}` : `${id}|`;

  useEffect(() => {
    pinProjectWeather(projectSite(project));
  }, [siteStamp, project]);

  useEffect(() => {
    const address = place.trim();
    if (latitude != null && longitude != null) return;
    if (address.length < 2) return;
    let cancelled = false;
    const run = () => {
      if (cancelled || !navigator.onLine) return;
      void geocodeSite(address).then((hit) => {
        if (cancelled || !hit) return;
        update((prev) => ({
          ...prev,
          projects: prev.projects.map((item) =>
            item.id === id && item.place.trim() === address && item.latitude == null
              ? { ...item, latitude: hit.latitude, longitude: hit.longitude }
              : item,
          ),
        }));
      });
    };
    run();
    window.addEventListener('online', run);
    return () => {
      cancelled = true;
      window.removeEventListener('online', run);
    };
  }, [id, place, latitude, longitude, update]);

  return null;
}

function Shell() {
  const route = useRoute();
  const { state, update, storageNote, user, authReady, uploadOffer, accountNote, acceptUpload, declineUpload } = useAppState();
  const { project } = useCurrentProject();
  const accountLabel = !authReady ? 'Account' : user ? user.email?.split('@')[0] || 'Signed in' : 'Sign in';
  const tab = tabFor(route);
  const printing = route.page === 'logs' && route.print;

  return (
    <div className="app">
      <a className="skip no-print" href="#content">
        Skip to content
      </a>
      <header className="topbar no-print">
        <div className="topbar-title">
          <a className="kicker kicker-link" href="#/project">
            {projectLabel(project)}
          </a>
          <p className="brand">Field Helper</p>
        </div>
        <div className="row">
          <a className="account-chip" href="#/account">
            {accountLabel}
          </a>
          <button
            type="button"
            className="btn small"
            onClick={() =>
              update((prev) => ({
                ...prev,
                settings: { ...prev.settings, theme: prev.settings.theme === 'dark' ? 'light' : 'dark' },
              }))
            }
          >
            {state.settings.theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>
      <ProjectSiteSync />
      <OnlineFlag />
      {storageNote ? <p className="callout warn no-print">{storageNote}</p> : null}
      {accountNote ? <p className="callout no-print">{accountNote}</p> : null}
      {uploadOffer ? (
        <div className="callout warn no-print">
          <strong>Upload this phone's records?</strong>
          <p>You are signed in. Records already on this phone can be merged into the account. Nothing already in the account is removed.</p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => void acceptUpload()}>
              Upload and merge
            </button>
            <button type="button" className="btn" onClick={declineUpload}>
              Not now
            </button>
          </div>
        </div>
      ) : null}
      <main id="content">
        {route.page === 'home' ? <Home /> : null}
        {route.page === 'guide' ? <Guide topicId={route.topic} /> : null}
        {route.page === 'calcs' ? <Calcs calcId={route.calc} /> : null}
        {route.page === 'logs' ? <Logs logId={route.log} print={route.print} today={route.today} focus={route.focus} entry={route.entry} /> : null}
        {route.page === 'project' ? <ProjectHome panel={route.panel} photoId={route.photoId} /> : null}
        {route.page === 'more' ? <MoreHome /> : null}
        {route.page === 'quiz' ? <Quiz /> : null}
        {route.page === 'first-week' ? <FirstWeek /> : null}
        {route.page === 'hold-points' ? <HoldPoints /> : null}
        {route.page === 'toolbox' ? <Toolbox /> : null}
        {route.page === 'units' ? <Units /> : null}
        {route.page === 'hours' ? <Hours /> : null}
        {route.page === 'backup' ? <Backup /> : null}
        {route.page === 'examples' ? <Examples /> : null}
        {route.page === 'about' ? <About /> : null}
        {route.page === 'account' ? <Account /> : null}
        {route.page === 'contractors' ? <Contractors mode={route.mode} id={route.id} /> : null}
        {route.page === 'crew' ? <Crew id={route.id} /> : null}
        {route.page === 'projects' ? <Projects id={route.id} /> : null}
      </main>
      {printing ? null : (
        <nav className="tabbar no-print" aria-label="Sections">
          {TABS.map((item) => (
            <a key={item.id} href={item.href} aria-current={tab === item.id ? 'page' : undefined}>
              <Icon name={item.id} />
              {item.label}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return <Shell />;
}
