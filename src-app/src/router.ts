export type Route =
  | { page: 'home' }
  | { page: 'guide'; topic: string | null }
  | { page: 'calcs'; calc: string | null }
  | { page: 'logs'; log: string | null; print: boolean; today: boolean; focus: 'photo' | 'work' | null; entry: string | null }
  | { page: 'project'; panel: 'map' | 'levels' | 'photos' | 'line'; photoId: string | null; lineId: string | null; scene?: '3d' | 'ground' }
  | { page: 'more' }
  | { page: 'quiz' }
  | { page: 'hold-points' }
  | { page: 'toolbox' }
  | { page: 'units' }
  | { page: 'hours' }
  | { page: 'backup' }
  | { page: 'examples' }
  | { page: 'about' }
  | { page: 'account' }
  | { page: 'contractors'; mode: 'people' | 'jobs' | 'person' | 'job'; id: string | null }
  | { page: 'crew'; id: string | null }
  | { page: 'projects'; id: string | null };

const MORE = new Set(['more', 'quiz', 'hold-points', 'toolbox', 'units', 'hours', 'backup', 'examples', 'about', 'account']);

/** Bookmarks for pages that have been removed. The app rewrites the hash. */
export function retiredHash(hash: string): string | null {
  const head = hash.replace(/^#\/?/, '').split('/').filter(Boolean)[0];
  if (head === 'first-week') return '#/';
  return null;
}

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const [head, second, third] = path.split('/').filter(Boolean);
  if (!head) return { page: 'home' };
  if (head === 'guide') return { page: 'guide', topic: second ?? null };
  if (head === 'calcs') return { page: 'calcs', calc: second ?? null };
  if (head === 'logs') {
    const focus = third === 'photo' ? 'photo' : third === 'work' ? 'work' : null;
    const entry = third && third !== 'print' && third !== 'today' && third !== 'photo' && third !== 'work' ? third : null;
    return { page: 'logs', log: second ?? null, print: third === 'print', today: third === 'today' || focus != null, focus, entry };
  }
  if (head === 'project') {
    if (second === 'levels') return { page: 'project', panel: 'levels', photoId: null, lineId: null };
    if (second === 'photos') return { page: 'project', panel: 'photos', photoId: null, lineId: null };
    if (second === '3d') return { page: 'project', panel: 'map', photoId: null, lineId: null, scene: '3d' };
    if (second === '3d-map') return { page: 'project', panel: 'map', photoId: null, lineId: null, scene: 'ground' };
    if (second === 'line' && third) return { page: 'project', panel: 'line', photoId: null, lineId: third };
    if (second === 'photo' && third) return { page: 'project', panel: 'map', photoId: third, lineId: null };
    return { page: 'project', panel: 'map', photoId: null, lineId: null };
  }
  if (head === 'crew') return { page: 'crew', id: second ?? null };
  if (head === 'projects') return { page: 'projects', id: second ?? null };
  if (head === 'contractors') {
    if (!second) return { page: 'contractors', mode: 'people', id: null };
    if (second === 'jobs') return { page: 'contractors', mode: 'jobs', id: null };
    if (second === 'job') return { page: 'contractors', mode: 'job', id: third ?? 'new' };
    return { page: 'contractors', mode: 'person', id: second };
  }
  if (MORE.has(head)) return { page: head } as Route;
  return { page: 'home' };
}

export type TabId = 'home' | 'diary' | 'map' | 'work' | 'photos' | 'more';

export function tabFor(route: Route): TabId {
  if (route.page === 'home') return 'home';
  if (route.page === 'logs' && route.focus === 'work') return 'work';
  if (route.page === 'logs' && (route.today || route.log === 'diary')) return 'diary';
  if (route.page === 'project' && route.panel === 'photos') return 'photos';
  if (route.page === 'projects') return 'home';
  if (route.page === 'project') return 'map';
  return 'more';
}

const LOG_TITLES: Record<string, string> = {
  diary: 'Diary',
  prestart: 'Prestart',
  dewatering: 'Dewatering',
  ass: 'ASS',
  pipe: 'Pipes',
  compaction: 'Compaction',
  traffic: 'Traffic',
};

/** Where the top-bar back arrow goes. Null on Home. */
export function backHref(route: Route): string | null {
  if (route.page === 'home') return null;
  if (route.page === 'guide' && route.topic) return '#/guide';
  if (route.page === 'calcs' && route.calc) return '#/calcs';
  if (route.page === 'logs' && route.log && !route.today && !route.focus) return '#/logs';
  if (route.page === 'project' && (route.panel === 'line' || route.panel === 'levels')) return '#/project';
  if (route.page === 'project' && route.photoId) return '#/project/photos';
  if (route.page === 'contractors' && route.mode === 'job') return '#/contractors/jobs';
  if (route.page === 'contractors' && route.mode === 'person') return '#/contractors';
  if (route.page === 'contractors' && route.mode === 'jobs') return '#/more';
  if (route.page === 'crew' && route.id) return '#/crew';
  if (route.page === 'projects' && route.id) return '#/projects';
  if (route.page === 'projects') return '#/';
  if (route.page === 'logs' && (route.focus === 'work' || route.today)) return '#/';
  if (route.page === 'project' && (route.panel === 'map' || route.panel === 'photos')) return '#/';
  if (route.page === 'more') return '#/';
  return '#/more';
}

export function pageTitle(route: Route): string {
  if (route.page === 'home') return 'Home';
  if (route.page === 'logs' && route.focus === 'work') return 'Work';
  if (route.page === 'logs' && route.log) return LOG_TITLES[route.log] ?? 'Log';
  if (route.page === 'logs') return 'Logs';
  if (route.page === 'project' && route.panel === 'photos') return 'Photos';
  if (route.page === 'project' && route.panel === 'levels') return 'Levels';
  if (route.page === 'project' && route.panel === 'line') return 'Line';
  if (route.page === 'project') return 'Map';
  if (route.page === 'more') return 'Menu';
  if (route.page === 'guide') return 'Guide';
  if (route.page === 'calcs') return 'Calcs';
  if (route.page === 'hold-points') return 'Hold points';
  if (route.page === 'toolbox') return 'Toolbox';
  if (route.page === 'quiz') return 'Quiz';
  if (route.page === 'units') return 'Units';
  if (route.page === 'hours') return 'Hours';
  if (route.page === 'backup') return 'Backup';
  if (route.page === 'examples') return 'Examples';
  if (route.page === 'about') return 'About';
  if (route.page === 'account') return 'Account';
  if (route.page === 'contractors') return 'Contractors';
  if (route.page === 'crew') return 'Crew';
  if (route.page === 'projects') return 'Job';
  return 'Field';
}

export function routeKey(route: Route): string {
  if (route.page === 'guide') return `guide:${route.topic ?? ''}`;
  if (route.page === 'calcs') return `calcs:${route.calc ?? ''}`;
  if (route.page === 'logs') return `logs:${route.log ?? ''}:${route.print ? 'print' : ''}:${route.today ? 'today' : ''}:${route.focus ?? ''}:${route.entry ?? ''}`;
  if (route.page === 'project') return `project:${route.panel}:${route.scene ?? ''}:${route.photoId ?? ''}:${route.lineId ?? ''}`;
  if (route.page === 'contractors') return `contractors:${route.mode}:${route.id ?? ''}`;
  if (route.page === 'crew') return `crew:${route.id ?? ''}`;
  if (route.page === 'projects') return `projects:${route.id ?? ''}`;
  return route.page;
}
