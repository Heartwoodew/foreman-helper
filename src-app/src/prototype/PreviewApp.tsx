/**
 * Throwaway phone prototype. Open #/preview.
 * Visual only: it does not change GPS, georeference, or plan-fit maths.
 * Every sheet keeps Close and its actions on screen. Detail sits behind an i.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ARCOS_LAYERS } from '../views/ArcosMap.tsx';
import { MAP_ATTRIBUTION } from '../views/MapChrome.tsx';
import { ProjectHome } from '../views/ProjectHome.tsx';
import { SiteMap } from '../views/SiteMap.tsx';
import { Icon } from '../components/ui.tsx';
import { searchContent } from '../content/search.ts';
import { brisbaneIso } from '../lib/dates.ts';
import { downloadText } from '../lib/download.ts';
import { requestTrimbleImport } from '../lib/import-store.ts';
import { OVERLAY_GROUPS, PLAN_SHEETS } from '../lib/mapprefs.ts';
import { locatedStructures } from '../lib/corrections.ts';
import { fixLabel, trimbleCsv, SPS_PAGE, SPS_PASSWORD, SPS_USER, SPS_WIFI_KEY, SPS_WIFI_SSID, type FixKind } from '../lib/rover.ts';
import { surveyBook, WORK_STATUSES, type WorkStatus } from '../lib/survey.ts';
import { readCachedForecast, type ForecastDay } from '../lib/weather.ts';
import { useHeading } from '../heading-context.tsx';
import { useRover } from '../rover-context.tsx';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import './preview.css';

const THEME_ORDER = ['earth', 'site', 'dark'] as const;
const THEME_LABEL = { earth: 'Earth', site: 'Site', dark: 'Dark' } as const;
const TABS = [
  ['home', 'Home'],
  ['diary', 'Diary'],
  ['map', 'Map'],
  ['work', 'Work'],
  ['photos', 'Photos'],
] as const;

type Tab = (typeof TABS)[number][0];

export function usePreviewHash(): boolean {
  const [on, setOn] = useState(() => window.location.hash.startsWith('#/preview'));
  useEffect(() => {
    const sync = () => setOn(window.location.hash.startsWith('#/preview'));
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return on;
}

function useRoute(): { screen: string; extra: string } {
  const [route, setRoute] = useState(() => readRoute());
  useEffect(() => {
    const sync = () => setRoute(readRoute());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return route;
}

function readRoute(): { screen: string; extra: string } {
  const [screen = 'home', extra = ''] = window.location.hash.replace(/^#\/preview\/?/, '').split('/').filter(Boolean);
  return { screen, extra };
}

function go(path: string) {
  const next = `#/preview/${path}`;
  if (window.location.hash !== next) window.location.hash = next;
}

function remember(screen: string) {
  if (screen === 'home' || screen === 'diary' || screen === 'map' || screen === 'work' || screen === 'photos' || screen === 'menu') {
    sessionStorage.setItem('pv-back', screen);
  }
}

function back() {
  go(sessionStorage.getItem('pv-back') || 'map');
}

function shortDay(date = new Date()): string {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Brisbane',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

function pillText(kind: FixKind): string {
  if (kind === 'fixed') return 'RTK';
  if (kind === 'float') return 'Float';
  if (kind === 'gps') return 'GPS';
  return 'GPS';
}

function clickMap(selector: string) {
  const node = document.querySelector(`.pv-slot ${selector}`);
  if (node instanceof HTMLElement) node.click();
}

export function PreviewApp() {
  const route = useRoute();
  const [mode, setMode] = useState<'2d' | '3d' | 'ground'>('2d');
  remember(route.screen);
  const sheet = route.screen === 'map' ? route.extra : '';

  return (
    <div className={route.screen === 'map' ? 'pv app map-focus' : 'pv'}>
      {route.screen === 'map' ? (
        <MapScreen mode={mode} setMode={setMode} sheet={sheet} />
      ) : route.screen === 'diary' ? (
        <DiaryScreen />
      ) : route.screen === 'work' ? (
        <WorkScreen />
      ) : route.screen === 'photos' ? (
        <PhotosScreen />
      ) : route.screen === 'menu' ? (
        <MenuScreen />
      ) : route.screen === 'gps' ? (
        <GpsScreen />
      ) : route.screen === 'calibrate' ? (
        <CalibrateScreen step={clampStep(route.extra, 5)} />
      ) : route.screen === 'rover' ? (
        <RoverScreen step={clampStep(route.extra, 4)} />
      ) : route.screen === 'ar' ? (
        <ArScreen />
      ) : route.screen === 'search' ? (
        <SearchScreen />
      ) : (
        <HomeScreen />
      )}
    </div>
  );
}

function clampStep(extra: string, count: number): number {
  const value = Number(extra);
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.min(count, Math.floor(value));
}

function TopBar({ info }: { info?: ReactNode }) {
  const { project } = useCurrentProject();
  const { fix } = useRover();
  return (
    <header className="pv-top">
      <a className="pv-job" href="#/preview/home">
        {project.name || 'Job'}
      </a>
      {info}
      <a className={`pv-gps${fix.kind === 'fixed' ? ' on' : ''}`} href="#/preview/gps">
        {pillText(fix.kind)}
      </a>
      <a className="pv-menu-btn" href="#/preview/menu">
        Menu
      </a>
    </header>
  );
}

function TabBar({ current }: { current: Tab | 'menu' }) {
  return (
    <nav className="pv-tabs" aria-label="Sections">
      {TABS.map(([id, label]) => (
        <a key={id} href={`#/preview/${id}`} aria-current={current === id ? 'page' : undefined}>
          <Icon name={id} />
          {label}
        </a>
      ))}
    </nav>
  );
}

function Sheet({
  title,
  onClose,
  children,
  foot,
  info,
  z = 40,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  foot?: ReactNode;
  info?: ReactNode;
  z?: number;
}) {
  return (
    <div className="pv-sheet" style={{ zIndex: z }} role="dialog" aria-modal="true" aria-label={title}>
      <header>
        <h2>{title}</h2>
        {info}
        <button type="button" className="pv-close" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="pv-body">{children}</div>
      {foot ? <footer>{foot}</footer> : null}
    </div>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="pv-i" aria-label={label} onClick={() => setOpen(true)}>
        i
      </button>
      {open ? (
        <Sheet title={label} onClose={() => setOpen(false)} z={80}>
          <div className="pv-note" style={{ minHeight: 0, border: 0, padding: 0, fontWeight: 700, lineHeight: 1.35 }}>
            {children}
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

function HomeScreen() {
  const { state } = useAppState();
  const name = state.settings.name.split(' ')[0] || 'Alex';
  const art = import.meta.env.BASE_URL;
  return (
    <>
      <TopBar info={<Info label="This phone">Records stay on this phone after the first load, with or without signal.</Info>} />
      <div className="pv-main">
        <div>
          <p className="pv-kicker">{shortDay()}</p>
          <h1>{name}</h1>
        </div>
        <div className="pv-actions">
          <a className="pv-action primary" href="#/preview/diary">
            <img src={`${art}ui/icons/todays-log-192.png`} alt="" />
            Log
          </a>
          <a className="pv-action" href="#/preview/photos">
            <img src={`${art}ui/icons/add-photo-192.png`} alt="" />
            Photo
          </a>
          <a className="pv-action" href="#/preview/work">
            <img src={`${art}ui/icons/mark-work-192.png`} alt="" />
            Work
          </a>
          <a className="pv-action" href="#/preview/map">
            <img src={`${art}ui/icons/map-96.png`} alt="" />
            Map
          </a>
        </div>
        <WeatherStrip />
        <a className="pv-line" href="#/preview/search">
          Search
        </a>
      </div>
      <TabBar current="home" />
    </>
  );
}

function WeatherStrip() {
  const [open, setOpen] = useState(false);
  const forecast = useMemo(() => {
    try {
      return readCachedForecast((key) => localStorage.getItem(key));
    } catch {
      return null;
    }
  }, []);
  const today = forecast?.days[0];
  const wet = forecast?.days.filter((day) => day.wet) ?? [];
  const line = today ? `${Math.round(today.maxC)}°${wet.length ? ` · Wet ${wet.map((day) => dayName(day)).join(' ')}` : ''}` : 'Weather';
  return (
    <>
      <button type="button" className="pv-line" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span>{line}</span>
        <span>{open ? 'Hide' : 'Days'}</span>
      </button>
      {open && forecast ? (
        <div className="pv-days">
          {forecast.days.map((day) => (
            <div key={day.date} className={day.wet ? 'wet' : ''}>
              <span>{dayName(day)}</span>
              <span>{Math.round(day.maxC)}°</span>
              <span>{day.wet ? 'Wet' : day.windy ? 'Wind' : 'Dry'}</span>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

function dayName(day: ForecastDay): string {
  return new Intl.DateTimeFormat('en-AU', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day.date}T00:00:00Z`));
}

function DiaryScreen() {
  const { project } = useCurrentProject();
  const { state } = useAppState();
  const today = brisbaneIso();
  const record = state.logs.diary.find((row) => row.projectId === project.id && row.date === today);
  const [date, setDate] = useState(record?.date || today);
  const [start, setStart] = useState(record?.fields.start || '');
  const [finish, setFinish] = useState(record?.fields.finish || '');
  const [weather, setWeather] = useState(record?.fields.weather || '');
  const [area, setArea] = useState(record?.fields.chainage || '');
  const [name, setName] = useState('');
  const [fold, setFold] = useState<'deliveries' | 'hazards' | 'notes' | null>(null);
  return (
    <>
      <TopBar />
      <div className="pv-main">
        <div className="pv-grid2">
          <label className="pv-field">
            <span>Date</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label className="pv-field">
            <span>Start</span>
            <input value={start} placeholder="07:00" onChange={(event) => setStart(event.target.value)} />
          </label>
          <label className="pv-field">
            <span>Finish</span>
            <input value={finish} placeholder="15:30" onChange={(event) => setFinish(event.target.value)} />
          </label>
          <label className="pv-field">
            <span>Weather</span>
            <input value={weather} placeholder="Fine" onChange={(event) => setWeather(event.target.value)} />
          </label>
        </div>
        <label className="pv-field">
          <span>Area</span>
          <input value={area} placeholder="Line 1A" onChange={(event) => setArea(event.target.value)} />
        </label>
        <div className="pv-line">
          <span>Prestart</span>
          <b>{record?.prestartPhotoIds?.length ?? 0}</b>
          <a className="pv-btn" href="#/preview/photos">Photo</a>
        </div>
        <div className="pv-line">
          <span>Costing</span>
          <b>{record?.costingPhotoIds?.length ?? 0}</b>
          <a className="pv-btn" href="#/preview/photos">Photo</a>
        </div>
        <div className="pv-crew">
          <input value={name} placeholder="Name" aria-label="Name" onChange={(event) => setName(event.target.value)} />
          <button type="button">Crew</button>
          <button type="button">Machine</button>
        </div>
        <button type="button" className="pv-fold" onClick={() => setFold('deliveries')}>Deliveries</button>
        <button type="button" className="pv-fold" onClick={() => setFold('hazards')}>Hazards</button>
        <button type="button" className="pv-fold" onClick={() => setFold('notes')}>Notes</button>
      </div>
      <TabBar current="diary" />
      {fold ? (
        <Sheet title={fold === 'deliveries' ? 'Deliveries' : fold === 'hazards' ? 'Hazards' : 'Notes'} onClose={() => setFold(null)} foot={<button type="button" className="pv-btn primary" onClick={() => setFold(null)}>Done</button>}>
          <textarea className="pv-note" aria-label={fold} defaultValue={fold === 'hazards' ? record?.fields.hazards || '' : fold === 'notes' ? record?.notes || '' : record?.fields.deliveries || ''} />
        </Sheet>
      ) : null}
    </>
  );
}

function WorkScreen() {
  const survey = useMemo(() => surveyBook(), []);
  const [finder, setFinder] = useState('');
  const [picked, setPicked] = useState('');
  const [status, setStatus] = useState<WorkStatus | ''>('');
  const needle = finder.trim().toLowerCase();
  const hits = needle
    ? survey.structures.filter((row) => `${row.id} ${row.type}`.toLowerCase().includes(needle)).slice(0, 4)
    : [];
  return (
    <>
      <TopBar info={<Info label="Mark work">Tap a pit or pipe. It stays in progress until you mark it finished.</Info>} />
      <div className="pv-main">
        <div className="pv-grid2">
          {WORK_STATUSES.map((step) => (
            <button key={step.id} type="button" className={status === step.id ? 'pv-btn primary' : 'pv-btn'} onClick={() => setStatus(step.id)} disabled={!picked}>
              {step.label}
            </button>
          ))}
        </div>
        <label className="pv-field">
          <span>Find</span>
          <input value={finder} placeholder="2/1A" onChange={(event) => setFinder(event.target.value)} />
        </label>
        {hits.length > 0 ? (
          hits.map((row) => (
            <button key={row.id} type="button" className="pv-hit" onClick={() => { setPicked(row.id); setFinder(''); }}>
              {row.type.trim() || 'Pit'} {row.id}
            </button>
          ))
        ) : (
          <div className="pv-work-map">
            <SiteMap
              structures={survey.structures}
              pipes={survey.pipes}
              visible={() => true}
              areas={[]}
              pins={[]}
              activeIds={picked ? [picked] : []}
              activeBox={null}
              mode="mark"
              onStructure={setPicked}
              onPipe={setPicked}
            />
          </div>
        )}
        <p className="pv-label" style={{ margin: 0 }}>{picked || '—'}</p>
      </div>
      <div className="pv-foot">
        <button type="button" className="pv-btn primary" disabled={!picked}>Finished</button>
      </div>
      <TabBar current="work" />
    </>
  );
}

function PhotosScreen() {
  const { state } = useAppState();
  const { project } = useCurrentProject();
  const [filter, setFilter] = useState('all');
  const count = Object.values(state.photoMeta).filter((meta) => !meta.projectId || meta.projectId === project.id).length;
  const filters = [
    ['all', 'All'],
    ['prestart', 'Prestart'],
    ['costing', 'Costing'],
    ['work', 'Work'],
  ];
  return (
    <>
      <TopBar />
      <div className="pv-main">
        <div className="pv-grid2">
          {filters.map(([id, label]) => (
            <button key={id} type="button" className={filter === id ? 'pv-btn primary' : 'pv-btn'} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <label className="pv-field">
          <span>Day</span>
          <input type="date" defaultValue={brisbaneIso()} />
        </label>
        <p className="pv-label" style={{ margin: 0 }}>{count === 0 ? 'None' : `${count}`}</p>
        <button type="button" className="pv-btn primary block">Add photo</button>
      </div>
      <TabBar current="photos" />
    </>
  );
}

function MenuScreen() {
  const { state, update } = useAppState();
  const links = [
    ['#/projects', 'Projects'],
    ['#/account', 'Account'],
    ['#/contractors', 'Contractors'],
    ['#/crew', 'Crew'],
    ['#/guide', 'Guide'],
    ['#/calcs', 'Calcs'],
    ['#/logs', 'Logs'],
    ['#/quiz', 'Quiz'],
    ['#/hold-points', 'Hold points'],
    ['#/toolbox', 'Toolbox'],
    ['#/units', 'Units'],
    ['#/hours', 'Hours'],
    ['#/examples', 'Examples'],
    ['#/backup', 'Backup'],
    ['#/about', 'About'],
  ];
  function cycleTheme() {
    update((prev) => {
      const index = THEME_ORDER.indexOf(prev.settings.theme);
      const theme = THEME_ORDER[(index + 1) % THEME_ORDER.length] ?? 'earth';
      return { ...prev, settings: { ...prev.settings, theme } };
    });
  }
  return (
    <>
      <TopBar />
      <div className="pv-tiles">
        <a href="#/preview/rover">Rover</a>
        <button type="button" onClick={requestTrimbleImport}>Import</button>
        <button type="button" onClick={cycleTheme}>{THEME_LABEL[state.settings.theme]}</button>
        {links.map(([href, label]) => (
          <a key={href} href={href}>{label}</a>
        ))}
      </div>
      <TabBar current="menu" />
    </>
  );
}

function MapScreen({
  mode,
  setMode,
  sheet,
}: {
  mode: '2d' | '3d' | 'ground';
  setMode: (mode: '2d' | '3d' | 'ground') => void;
  sheet: string;
}) {
  const pose = useHeading();
  useEffect(() => {
    const id = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 400);
    return () => window.clearTimeout(id);
  }, [mode]);
  const modeLabel = mode === 'ground' ? '3D map' : mode === '3d' ? '3D' : '2D';
  return (
    <>
      <TopBar />
      <div className="pv-slot">
        <ProjectHome panel="map" photoId={null} lineId={null} scene={mode === '2d' ? undefined : mode} />
        <button type="button" className="pv-i pv-float info" aria-label="Imagery" onClick={() => go('map/about')}>
          i
        </button>
        <button type="button" className="pv-float fit" onClick={() => go('map/fit')}>
          Plan fit
        </button>
      </div>
      <div className="pv-dock">
        <button type="button" onClick={() => go('map/modes')}>
          {modeLabel}
          <small>View</small>
        </button>
        <button type="button" onClick={() => go('map/layers')}>
          Layers
        </button>
        <button type="button" onClick={() => go('map/tools')}>
          Tools
        </button>
        <button type="button" className="primary" onClick={() => go('diary')}>
          Pin
        </button>
      </div>
      <TabBar current="map" />
      {sheet === 'modes' ? (
        <Sheet title="View" onClose={() => go('map')}>
          <div className="pv-actions">
            {(['2d', '3d', 'ground'] as const).map((item) => (
              <button key={item} type="button" className={mode === item ? 'pv-action primary' : 'pv-action'} onClick={() => { setMode(item); go('map'); }}>
                {item === '2d' ? '2D' : item === '3d' ? '3D' : '3D map'}
              </button>
            ))}
          </div>
        </Sheet>
      ) : null}
      {sheet === 'layers' ? <LayersSheet /> : null}
      {sheet === 'tools' ? <ToolsSheet mode={mode} headingUp={pose.headingUp} onHeading={() => pose.setHeadingUp(!pose.headingUp)} /> : null}
      {sheet === 'views' ? <ViewsSheet /> : null}
      {sheet === 'fit' ? (
        <Sheet title="Plan fit" onClose={() => go('map')} foot={
          <>
            <button type="button" className="pv-btn" onClick={() => go('map')}>Preview</button>
            <button type="button" className="pv-btn primary" onClick={() => go('map')}>Accept</button>
            <button type="button" className="pv-btn" onClick={() => go('map')}>Reset</button>
          </>
        }>
          <div className="pv-line">
            <span>Stormwater plan</span>
            <Info label="Plan fit">Photos tagged to a pit, and the tower-tied 1/1J and 2/1J positions, are the control. Phone GPS is about 3–5 m, so a fit waits for at least two points. Accept keeps this fit as its own layer. Reset drops it. Survey numbers stay in the book.</Info>
          </div>
        </Sheet>
      ) : null}
      {sheet === 'about' ? (
        <Sheet title="Imagery" onClose={() => go('map')}>
          <p style={{ margin: 0, fontWeight: 700 }}>{MAP_ATTRIBUTION}</p>
        </Sheet>
      ) : null}
    </>
  );
}

function LayersSheet() {
  const [on, setOn] = useState<Record<string, boolean>>(() => {
    const next: Record<string, boolean> = {};
    for (const layer of ARCOS_LAYERS) next[layer.id] = true;
    for (const group of OVERLAY_GROUPS) next[group.id] = group.id !== 'earthworks';
    for (const sheet of PLAN_SHEETS) if (sheet.map) next[sheet.id] = sheet.id === 'stormwater-layout';
    return next;
  });
  const [base, setBase] = useState('imagery');
  function toggle(id: string) {
    setOn((prev) => ({ ...prev, [id]: !prev[id] }));
  }
  const plans = PLAN_SHEETS.filter((sheet) => sheet.map);
  return (
    <Sheet
      title="Layers"
      onClose={() => go('map')}
      foot={
        <>
          <button type="button" className="pv-btn" onClick={requestTrimbleImport}>Import</button>
          <button type="button" className="pv-btn" onClick={() => go('map')}>3D look</button>
        </>
      }
    >
      <div className="pv-chips">
        {[
          ['imagery', 'Imagery'],
          ['topdown', 'Top-down'],
          ['cutfill', 'Cut / fill'],
          ['plan', 'Plan'],
          ['grid', 'Grid'],
        ].map(([id, label]) => (
          <button key={id} type="button" className={base === id ? 'pv-chip on' : 'pv-chip'} onClick={() => setBase(id)}>
            {label}
          </button>
        ))}
      </div>
      <label className="pv-field">
        <span>Opacity</span>
        <input className="pv-range" type="range" min={0} max={100} defaultValue={50} aria-label="Opacity" />
      </label>
      <div className="pv-chips">
        {ARCOS_LAYERS.map((layer) => (
          <button key={layer.id} type="button" className={on[layer.id] ? 'pv-chip on' : 'pv-chip'} onClick={() => toggle(layer.id)}>
            {layer.label}
          </button>
        ))}
        {plans.map((sheet) => (
          <button key={sheet.id} type="button" className={on[sheet.id] ? 'pv-chip on' : 'pv-chip'} onClick={() => toggle(sheet.id)}>
            {sheet.label}
          </button>
        ))}
        {OVERLAY_GROUPS.map((group) => (
          <button key={group.id} type="button" className={on[group.id] ? 'pv-chip on' : 'pv-chip'} onClick={() => toggle(group.id)}>
            {group.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function ToolsSheet({
  mode,
  headingUp,
  onHeading,
}: {
  mode: '2d' | '3d' | 'ground';
  headingUp: boolean;
  onHeading: () => void;
}) {
  const [height, setHeight] = useState(1);
  const tools = [
    ['Search', () => go('search')],
    [headingUp ? 'Heading' : 'North', onHeading],
    ['Calibrate', () => go('calibrate')],
    ['AR', () => go('ar')],
    ['Rover', () => clickMap('button[aria-label="Fly to Rover"], button[aria-label="Locate"], button[aria-label="Fly to pin"]')],
    ['Views', () => go('map/views')],
    ['Zoom in', () => clickMap('button[aria-label="Zoom in"]')],
    ['Zoom out', () => clickMap('button[aria-label="Zoom out"]')],
    ['Fit', () => clickMap('button[aria-label="Reset view"]')],
  ] as const;
  return (
    <Sheet title="Tools" onClose={() => go('map')}>
      <div className="pv-chips">
        {tools.map(([label, action]) => (
          <button key={label} type="button" className={`pv-chip pv-wide${label === 'Heading' ? ' on' : ''}`} onClick={action}>
            {label}
          </button>
        ))}
      </div>
      {mode === 'ground' ? (
        <label className="pv-field">
          <span>Height {height.toFixed(1)}×</span>
          <input className="pv-range" type="range" min={0.5} max={3} step={0.1} value={height} aria-label="Height" onChange={(event) => setHeight(Number(event.target.value))} />
        </label>
      ) : null}
    </Sheet>
  );
}

function ViewsSheet() {
  return (
    <Sheet title="Views" onClose={() => go('map/tools')} foot={<button type="button" className="pv-btn" onClick={() => go('map')}>Orbit</button>}>
      <div className="pv-chips">
        {['Overview', 'Supermarket', 'Tenancies', 'Fast food', 'Car wash', 'Stormwater', 'Top-down'].map((label) => (
          <button key={label} type="button" className="pv-chip pv-wide" onClick={() => go('map')}>
            {label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function GpsScreen() {
  const { fix, poleHeight } = useRover();
  const accuracy = fix.accuracy == null ? '—' : `±${fix.accuracy < 10 ? fix.accuracy.toFixed(2) : fix.accuracy.toFixed(0)} m`;
  function exportShot() {
    if (fix.mgaE == null || fix.mgaN == null) return;
    downloadText('rover-mga2020.csv', trimbleCsv([{ point: 'ROVER', n: fix.mgaN, e: fix.mgaE, rl: fix.rl, code: fixLabel(fix.kind) }]), 'text/csv');
  }
  return (
    <Sheet
      title="GPS"
      onClose={back}
      foot={
        <>
          <button type="button" className="pv-btn primary" onClick={() => go('rover')}>Setup</button>
          <button type="button" className="pv-btn" onClick={exportShot} disabled={fix.mgaE == null}>Export</button>
          <button type="button" className="pv-btn" onClick={requestTrimbleImport}>Import</button>
        </>
      }
    >
      <div className="pv-line">
        <strong>{fixLabel(fix.kind)}</strong>
        <Info label="Height">GNSS height minus the {poleHeight.toFixed(2)} m pole. Not an AHD level.</Info>
      </div>
      <dl className="pv-stats">
        <div><dt>Accuracy</dt><dd>{accuracy}</dd></div>
        <div><dt>Easting</dt><dd>{fix.mgaE == null ? '—' : fix.mgaE.toFixed(3)}</dd></div>
        <div><dt>Northing</dt><dd>{fix.mgaN == null ? '—' : fix.mgaN.toFixed(3)}</dd></div>
        <div><dt>RL</dt><dd>{fix.rl == null ? '—' : fix.rl.toFixed(3)}</dd></div>
      </dl>
    </Sheet>
  );
}

const CAL_TITLES = ['Feed', 'Point', 'Walk', 'Compass', 'Done'] as const;

function CalibrateScreen({ step }: { step: number }) {
  const { fix } = useRover();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  const spots = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return locatedStructures(surveyBook().structures).flatMap((row) => {
      if (row.e == null || row.n == null) return [];
      const label = `${row.type.trim() || 'Point'} ${row.id}`;
      if (needle && !label.toLowerCase().includes(needle)) return [];
      return [{ id: row.id, label }];
    });
  }, [query]);
  const accuracy = fix.accuracy == null ? '—' : `±${fix.accuracy < 10 ? fix.accuracy.toFixed(2) : fix.accuracy.toFixed(0)} m`;
  const title = CAL_TITLES[step - 1] ?? 'Feed';
  function next() {
    if (step >= 5) back();
    else go(`calibrate/${step + 1}`);
  }
  return (
    <Sheet
      title={title}
      onClose={back}
      info={<Info label="Calibrate">Stand on a known pit, then a second point or a 5 m straight walk. On this phone, Trimble Mobile Manager has to be the mock location app.</Info>}
      foot={
        <>
          <button type="button" className="pv-btn" onClick={() => (step > 1 ? go(`calibrate/${step - 1}`) : back())}>Back</button>
          <button type="button" className="pv-btn" onClick={next}>Skip</button>
          <button type="button" className="pv-btn primary" onClick={next}>{step === 5 ? 'Done' : step === 2 ? 'Confirm' : 'Next'}</button>
        </>
      }
    >
      <ol className="pv-dots" aria-label="Steps">
        {CAL_TITLES.map((name, index) => (
          <li key={name} className={index + 1 === step ? 'on' : ''}>{index + 1}</li>
        ))}
      </ol>
      {step === 1 ? (
        <div className="pv-status">
          <strong>{fix.kind === 'off' ? 'No feed' : fixLabel(fix.kind)}</strong>
          <span>{accuracy}</span>
          <span>{fix.mgaE == null ? 'No coordinates' : `E ${fix.mgaE.toFixed(1)}`}</span>
        </div>
      ) : null}
      {step === 2 || step === 3 ? (
        <>
          <label className="pv-field">
            <span>{step === 2 ? 'Point' : 'Second point'}</span>
            <input value={query} placeholder="Pit" onChange={(event) => setQuery(event.target.value)} />
          </label>
          <div className="pv-points" role="listbox">
            {spots.slice(0, 12).map((spot) => (
              <button key={spot.id} type="button" className={picked === spot.id ? 'pv-hit primary' : 'pv-hit'} onClick={() => setPicked(spot.id)}>
                {spot.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {step === 3 ? <p className="pv-label" style={{ margin: 0 }}>Walk 5 m, or pick the pit you walked to.</p> : null}
      {step === 4 ? (
        <div className="pv-status">
          <strong>Level the phone</strong>
          <span>Point the top the way you walked</span>
        </div>
      ) : null}
      {step === 5 ? (
        <div className="pv-stats">
          <div><dt>Feed</dt><dd>{fixLabel(fix.kind)}</dd></div>
          <div><dt>Point</dt><dd>{picked || '—'}</dd></div>
        </div>
      ) : null}
    </Sheet>
  );
}

const ROVER_TITLES = ['Connect', 'Pair', 'NTRIP', 'Check'] as const;

function RoverScreen({ step }: { step: number }) {
  const [copied, setCopied] = useState('');
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied('');
    }
  }
  return (
    <Sheet
      title={ROVER_TITLES[step - 1] ?? 'Connect'}
      onClose={back}
      foot={
        <>
          <button type="button" className="pv-btn" onClick={() => (step > 1 ? go(`rover/${step - 1}`) : back())}>Back</button>
          <button type="button" className="pv-btn primary" onClick={() => (step >= 4 ? back() : go(`rover/${step + 1}`))}>{step === 4 ? 'Done' : 'Next'}</button>
        </>
      }
    >
      <ol className="pv-dots" aria-label="Steps">
        {ROVER_TITLES.map((name, index) => (
          <li key={name} className={index + 1 === step ? 'on' : ''}>{index + 1}</li>
        ))}
      </ol>
      {step === 1 ? (
        <>
          <div className="pv-line">
            <span>{SPS_WIFI_SSID}</span>
            <Info label="Connect">Join the rover Wi-Fi, then turn on NMEA GGA, GSA, GST and RMC over Bluetooth.</Info>
          </div>
          <CopyRow label="Wi-Fi" value={SPS_WIFI_KEY} copied={copied} onCopy={copy} />
          <CopyRow label="Page" value={SPS_PAGE} copied={copied} onCopy={copy} />
          <CopyRow label="User" value={SPS_USER} copied={copied} onCopy={copy} />
          <CopyRow label="Password" value={SPS_PASSWORD} copied={copied} onCopy={copy} />
        </>
      ) : null}
      {step === 2 ? (
        <div className="pv-line"><span>Bluetooth</span><Info label="Pair">Settings, Bluetooth, pair the SPS985. Accept the prompt.</Info></div>
      ) : null}
      {step === 3 ? (
        <div className="pv-line"><span>NTRIP</span><Info label="NTRIP">Point Lefebure at the caster and the paired Bluetooth port. Set it as the mock location app.</Info></div>
      ) : null}
      {step === 4 ? (
        <div className="pv-status"><strong>Check the fix</strong><span>RTK before you calibrate</span></div>
      ) : null}
    </Sheet>
  );
}

function CopyRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: string;
  onCopy: (label: string, value: string) => void;
}) {
  return (
    <div className="pv-copy">
      <div>
        <span>{label}</span>
        <b style={{ display: 'block' }}>{value}</b>
      </div>
      <button type="button" className="pv-btn" onClick={() => onCopy(label, value)}>{copied === label ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

function ArScreen() {
  return (
    <>
      <TopBar />
      <div className="pv-ar" aria-hidden="true"><i /></div>
      <div className="pv-foot">
        <button type="button" className="pv-btn" onClick={back}>Close</button>
        <button type="button" className="pv-btn primary" onClick={() => go('calibrate')}>Calibrate</button>
      </div>
      <TabBar current="map" />
    </>
  );
}

function SearchScreen() {
  const [query, setQuery] = useState('');
  const hits = query.trim() ? searchContent(query).slice(0, 8) : [];
  return (
    <Sheet title="Search" onClose={back}>
      <label className="pv-field">
        <span>Find</span>
        <input value={query} placeholder="Pit, term, calc" onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="pv-points">
        {hits.map((hit) => (
          <a key={`${hit.href}-${hit.title}`} className="pv-hit" href={hit.href}>
            {hit.title}
          </a>
        ))}
      </div>
    </Sheet>
  );
}
