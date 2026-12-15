import { useEffect, useState } from 'react';
import { desktopCommand } from './lib/desktop.ts';
import { Icon } from './components/ui.tsx';
import { geocodeSite, pinProjectWeather, projectLabel, projectSite } from './lib/projects.ts';
import { backHref, pageTitle, parseHash, retiredHash, routeKey, tabFor, type Route, type TabId } from './router.ts';
import { useAppState } from './state-context.tsx';
import { useCurrentProject } from './use-project.ts';
import { Calcs } from './views/Calcs.tsx';
import { Account } from './views/Account.tsx';
import { Contractors } from './views/Contractors.tsx';
import { Crew } from './views/Crew.tsx';
import { About, Backup, Examples, HoldPoints, Hours, MoreHome, Toolbox, Units } from './views/Extras.tsx';
import { Guide } from './views/Guide.tsx';
import { Home } from './views/Home.tsx';
import { Logs } from './views/Logs.tsx';
import { ProjectHome } from './views/ProjectHome.tsx';
import { Projects } from './views/Projects.tsx';
import { Quiz } from './views/Quiz.tsx';
import { RoverProvider } from './rover-context.tsx';
import { HeadingProvider } from './heading-context.tsx';
import { RoverPill } from './views/RoverPill.tsx';
import { RoverWizard } from './views/RoverWizard.tsx';
import { LocationWizard } from './views/LocationWizard.tsx';
import { FirstRun } from './views/FirstRun.tsx';

function readRoute(): Route {
  const retired = retiredHash(window.location.hash);
  if (retired) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${retired}`);
    return parseHash(retired);
  }
  return parseHash(window.location.hash);
}

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(readRoute());
    onChange();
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
  { id: 'map', href: '#/project', label: 'Map' },
  { id: 'work', href: '#/logs/diary/work', label: 'Work' },
  { id: 'diary', href: '#/logs/diary/today', label: 'Diary' },
  { id: 'photos', href: '#/project/photos', label: 'Photos' },
];

const THEME_ORDER = ['earth', 'site', 'dark'] as const;
const THEME_LABEL = { site: 'Site', dark: 'Dark', earth: 'Earth' } as const;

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

const DESK_LINKS = [
  { href: '#/', label: 'Home' },
  { href: '#/logs/diary/today', label: 'Diary' },
  { href: '#/project', label: 'Map' },
  { href: '#/project/3d-map', label: '3D map' },
  { href: '#/logs/diary/work', label: 'Mark work' },
  { href: '#/project/photos', label: 'Photos' },
  { href: '#/logs', label: 'Logs' },
  { href: '#/guide', label: 'Guide' },
  { href: '#/calcs', label: 'Calcs' },
  { href: '#/more', label: 'More' },
] as const;

function deskCurrent(route: Route, href: string): boolean {
  if (href === '#/') return route.page === 'home';
  if (href === '#/logs/diary/work') return route.page === 'logs' && route.focus === 'work';
  if (href === '#/logs/diary/today') return route.page === 'logs' && route.today && route.focus !== 'work';
  if (href === '#/project/photos') return route.page === 'project' && route.panel === 'photos';
  if (href === '#/project/3d-map') return route.page === 'project' && route.scene === 'ground';
  if (href === '#/project') return route.page === 'project' && route.panel !== 'photos' && route.scene !== 'ground';
  if (href === '#/logs') return route.page === 'logs' && !route.today && route.log == null;
  if (href === '#/guide') return route.page === 'guide';
  if (href === '#/calcs') return route.page === 'calcs';
  if (href === '#/more') return route.page === 'more';
  return false;
}

function DesktopNav({ route }: { route: Route }) {
  return (
    <nav className="desktop-nav no-print" aria-label="Desktop">
      <p className="brand">Civcorp Field</p>
      {DESK_LINKS.map((item) => (
        <a key={item.href} href={item.href} aria-current={deskCurrent(route, item.href) ? 'page' : undefined}>
          {item.label}
        </a>
      ))}
    </nav>
  );
}

function Shell() {
  const route = useRoute();
  const { state, update, storageNote, user, authReady, uploadOffer, accountNote, acceptUpload, declineUpload } = useAppState();
  const { project } = useCurrentProject();
  const accountLabel = !authReady ? 'Account' : user ? user.email?.split('@')[0] || 'Signed in' : 'Sign in';
  const tab = tabFor(route);
  const printing = route.page === 'logs' && route.print;
  const mapFocus = route.page === 'project' && route.panel === 'map';
  const back = backHref(route);
  const [saved, setSaved] = useState('');
  useEffect(() => {
    const onSaved = (event: Event) => setSaved(String((event as CustomEvent).detail ?? ''));
    window.addEventListener('ffh-saved', onSaved);
    return () => window.removeEventListener('ffh-saved', onSaved);
  }, []);

  function cycleTheme() {
    update((prev) => {
      const index = THEME_ORDER.indexOf(prev.settings.theme);
      const theme = THEME_ORDER[(index + 1) % THEME_ORDER.length] ?? 'earth';
      return { ...prev, settings: { ...prev.settings, theme } };
    });
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (desktopCommand(event) !== 'new-entry') return;
      event.preventDefault();
      window.location.hash = '#/logs/diary/today';
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={mapFocus ? 'app map-focus' : 'app'}>
      <a className="skip no-print" href="#content">
        Skip to content
      </a>
      {printing ? null : <DesktopNav route={route} />}
      <header className="topbar no-print">
        {back ? (
          <a className="back-arrow" data-back href={back} aria-label="Back">
            ←
          </a>
        ) : null}
        <div className="topbar-title">
          {route.page === 'home' ? (
            <>
              <a className="kicker kicker-link" href="#/projects" title={projectLabel(project)}>
                {project.name || 'Job'}
              </a>
              <a className="brand" href="#/">Civcorp Field</a>
            </>
          ) : (
            <p className="page-title">{pageTitle(route)}</p>
          )}
        </div>
        {saved && route.page === 'logs' ? (
          <span className="saved-tick" role="status" aria-label={saved === 'saved' ? 'Saved' : saved}>
            {saved === 'saved' ? '✓' : saved === 'saving' ? '…' : '!'}
          </span>
        ) : null}
        <div className="topbar-actions">
          <RoverPill compact />
          <div className="topbar-secondary">
            <a className="btn small" href="#/more">
              More
            </a>
            <a className="account-chip" href="#/account">
              {accountLabel}
            </a>
            <button type="button" className="btn small" onClick={cycleTheme}>
              {THEME_LABEL[state.settings.theme]}
            </button>
          </div>
          <details className="topbar-overflow">
            <summary>Menu</summary>
            <div className="topbar-overflow-panel">
              <a href="#/more">More</a>
              <a href="#/account">{accountLabel}</a>
              <button type="button" onClick={cycleTheme}>
                Theme: {THEME_LABEL[state.settings.theme]}
              </button>
            </div>
          </details>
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
        {route.page === 'project' ? <ProjectHome panel={route.panel} photoId={route.photoId} lineId={route.lineId} scene={route.scene} /> : null}
        {route.page === 'more' ? <MoreHome /> : null}
        {route.page === 'quiz' ? <Quiz /> : null}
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
  return (
    <RoverProvider>
      <HeadingProvider>
        <Shell />
        <RoverWizard />
        <LocationWizard />
        <FirstRun />
      </HeadingProvider>
    </RoverProvider>
  );
}
