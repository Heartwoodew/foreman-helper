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
  if (route.page === 'project' || route.page === 'projects') return 'map';
  return 'more';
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
