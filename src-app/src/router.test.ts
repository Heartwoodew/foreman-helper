import { describe, expect, it } from 'vitest';
import { backHref, pageTitle, parseHash, retiredHash, tabFor } from './router.ts';

describe('log routes', () => {
  it('opens today’s diary without treating it as the print view', () => {
    expect(parseHash('#/logs/diary/today')).toEqual({ page: 'logs', log: 'diary', print: false, today: true, focus: null, entry: null });
    expect(parseHash('#/logs/diary/print')).toEqual({ page: 'logs', log: 'diary', print: true, today: false, focus: null, entry: null });
    expect(parseHash('#/logs/diary/photo')).toEqual({ page: 'logs', log: 'diary', print: false, today: true, focus: 'photo', entry: null });
    expect(parseHash('#/logs')).toEqual({ page: 'logs', log: null, print: false, today: false, focus: null, entry: null });
    expect(parseHash('#/project')).toEqual({ page: 'project', panel: 'map', photoId: null, lineId: null });
    expect(parseHash('#/project/3d')).toEqual({ page: 'project', panel: 'map', photoId: null, lineId: null, scene: '3d' });
    expect(parseHash('#/project/3d-map')).toEqual({ page: 'project', panel: 'map', photoId: null, lineId: null, scene: 'ground' });
    expect(parseHash('#/project/photos')).toEqual({ page: 'project', panel: 'photos', photoId: null, lineId: null });
    expect(parseHash('#/project/photo/pit-1')).toEqual({ page: 'project', panel: 'map', photoId: 'pit-1', lineId: null });
    expect(parseHash('#/project/levels')).toEqual({ page: 'project', panel: 'levels', photoId: null, lineId: null });
    expect(parseHash('#/project/line/1A')).toEqual({ page: 'project', panel: 'line', photoId: null, lineId: '1A' });
    expect(parseHash('#/first-week')).toEqual({ page: 'home' });
    expect(retiredHash('#/first-week')).toBe('#/');
    expect(retiredHash('#/more')).toBeNull();
  });

  it('sends the back arrow home from a tab and to the parent from a nested page', () => {
    expect(backHref(parseHash('#/'))).toBeNull();
    expect(backHref(parseHash('#/project'))).toBe('#/');
    expect(backHref(parseHash('#/logs/diary/today'))).toBe('#/');
    expect(backHref(parseHash('#/logs/diary/work'))).toBe('#/');
    expect(backHref(parseHash('#/project/photos'))).toBe('#/');
    expect(backHref(parseHash('#/more'))).toBe('#/');
    expect(backHref(parseHash('#/projects'))).toBe('#/');
    expect(backHref(parseHash('#/guide'))).toBe('#/more');
    expect(backHref(parseHash('#/guide/pipes'))).toBe('#/guide');
    expect(backHref(parseHash('#/calcs/grade'))).toBe('#/calcs');
    expect(backHref(parseHash('#/logs/prestart'))).toBe('#/logs');
    expect(pageTitle(parseHash('#/logs/diary/today'))).toBe('Diary');
    expect(pageTitle(parseHash('#/logs/diary/work'))).toBe('Work');
    expect(tabFor(parseHash('#/projects'))).toBe('home');
    expect(tabFor(parseHash('#/project'))).toBe('map');
  });
});
