import { useEffect, useState } from 'react';
import { Icon } from './components/ui.tsx';
import { parseHash, routeKey, tabFor, type Route, type TabId } from './router.ts';
import { useAppState } from './state-context.tsx';
import { Calcs } from './views/Calcs.tsx';
import { About, Backup, Examples, FirstWeek, HoldPoints, Hours, MoreHome, Toolbox, Units } from './views/Extras.tsx';
import { Guide } from './views/Guide.tsx';
import { Home } from './views/Home.tsx';
import { Logs } from './views/Logs.tsx';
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

function Shell() {
  const route = useRoute();
  const { state, update, storageNote } = useAppState();
  const tab = tabFor(route);
  const printing = route.page === 'logs' && route.print;

  return (
    <div className="app">
      <a className="skip no-print" href="#content">
        Skip to content
      </a>
      <header className="topbar no-print">
        <div>
          <p className="kicker">Civcorp · Yatala</p>
          <p className="brand">Field Helper</p>
        </div>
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
      </header>
      <OnlineFlag />
      {storageNote ? <p className="callout warn no-print">{storageNote}</p> : null}
      <main id="content">
        {route.page === 'home' ? <Home /> : null}
        {route.page === 'guide' ? <Guide topicId={route.topic} /> : null}
        {route.page === 'calcs' ? <Calcs calcId={route.calc} /> : null}
        {route.page === 'logs' ? <Logs logId={route.log} print={route.print} /> : null}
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
